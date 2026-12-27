import { create } from 'zustand';
import { AppState, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import Constants from 'expo-constants';
import { apiService } from '@/services/endpoints';
import { usePlayerStore, type PlaybackSession, type RemoteOutput } from '@/store/playerStore';
import type {
  ConnectCommand,
  ConnectCommandName,
  ConnectDevice,
  ConnectPlayerState,
  PlayableTrack,
} from '@/types';
import {
  COMMAND_BYTES,
  HEARTBEAT_BYTES,
  describeSession,
  fromConnectTrack,
  repeatOf,
  reportAge,
  toConnectTrack,
  trackIdentity,
} from '@/utils/connect';

/**
 * Steeny Connect: one account plays on one device at a time, and every other
 * device shows that playback and controls it. Which device makes the sound is
 * `target` (`null` means this one). While there is a target the player store
 * mirrors it, so no screen has to know where the music actually is.
 */

const WEB = Platform.OS === 'web';
const DEVICE_ID_KEY = 'steeny_connect_device_id';
const ENABLED_KEY = 'steeny_connect_enabled';
const CLIENT_TYPE = WEB ? 'browser' : 'mobile';
const DEVICE_NAME = Constants.deviceName || (WEB ? 'Браузер' : 'Телефон');

const BUSY_SYNC_MS = 2000;
const IDLE_SYNC_MS = 3000;
const TICK_MS = 500;
/** How long this device trusts its own command over the report of the other one. */
const EXPECT_MS = 3500;
/** Starting a track takes the other device longer: it has to open the stream. */
const EXPECT_LOAD_MS = 9000;
/** A device that was told to stop keeps reporting music until it hears about it. */
const LEAVING_MS = 10_000;
const ERROR_MS = 6000;

const randomId = () =>
  `rn-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 10).padEnd(8, '0')}`;
const wait = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms));
const statusOf = (error: unknown) => (error as { response?: { status?: number } })?.response?.status;

const readDeviceId = async (): Promise<string> => {
  // Every browser tab is a player of its own, so its id lives as long as the tab.
  const storage = WEB ? window.sessionStorage : AsyncStorage;
  try {
    const saved = await storage.getItem(DEVICE_ID_KEY);
    if (saved) return saved;
    const id = randomId();
    await storage.setItem(DEVICE_ID_KEY, id);
    return id;
  } catch {
    return randomId();
  }
};

interface ConnectState {
  /** The listener's switch: off hides this device from the others. */
  enabled: boolean;
  /** The server answered, so the list of devices is current. */
  online: boolean;
  deviceId: string | null;
  deviceName: string;
  /** The other devices of the account that are open now. */
  devices: ConnectDevice[];
  /** The device that makes the sound; `null` when it is this one. */
  target: ConnectDevice | null;
  /** Loudness of `target`. */
  targetVolume: number;
  /** The device playback is being moved to. */
  connectingId: string | null;
  error: string | null;
  start: () => Promise<void>;
  stop: () => void;
  setEnabled: (enabled: boolean) => Promise<void>;
  refresh: () => void;
  /** Moves playback to a device, `null` for this one. */
  select: (deviceId: string | null) => Promise<void>;
  setVolume: (volume: number) => void;
  /** A listening room keeps the sound here for as long as it is open. */
  hold: (held: boolean) => void;
}

/** What this device told the target to do, until the target reports the same. */
interface Expectation {
  until: number;
  patch: ConnectPlayerState;
}

/** Last known position of the target and when it was true. */
interface Clock {
  position: number;
  at: number;
  duration: number;
  playing: boolean;
}

const STOPPED: Clock = { position: 0, at: 0, duration: 0, playing: false };

let run = 0;
let held = false;
let syncing = false;
let syncTimer: ReturnType<typeof setTimeout> | null = null;
let tickTimer: ReturnType<typeof setInterval> | null = null;
let seekTimer: ReturnType<typeof setTimeout> | null = null;
let volumeTimer: ReturnType<typeof setTimeout> | null = null;
let expectation: Expectation | null = null;
let clock: Clock = STOPPED;
let leaving: { id: string; until: number } | null = null;
let lastSyncAt = 0;
let localStartedAt = 0;
let errorTimer: ReturnType<typeof setTimeout> | null = null;
/** Devices that were playing at the previous sync; `null` before the first one. */
let wasPlaying: Set<string> | null = null;
/** Rows the listener started from, so that a mirrored track keeps its key and plays count. */
let catalog = new Map<string, PlayableTrack>();
const acknowledged = new Set<number>();
const applied = new Set<number>();
const outgoing = new Map<string, Promise<unknown>>();

const clockPosition = () => {
  const passed = clock.playing ? (Date.now() - clock.at) / 1000 : 0;
  const position = clock.position + passed;
  return clock.duration > 0 ? Math.min(clock.duration, position) : position;
};

export const useConnectStore = create<ConnectState>((set, get) => {
  const player = usePlayerStore;

  const fail = (error: string) => {
    set({ error });
    if (errorTimer) clearTimeout(errorTimer);
    errorTimer = setTimeout(() => set({ error: null }), ERROR_MS);
  };

  const send = (targetId: string, command: ConnectCommandName, payload: object) => {
    const body = {
      sender_device_id: get().deviceId ?? '',
      target_device_id: targetId,
      request_id: randomId(),
      command,
      payload: payload as Record<string, unknown>,
    };
    // Taps must reach one device in the order they were made.
    const task = (outgoing.get(targetId) ?? Promise.resolve())
      .catch(() => {})
      .then(() => apiService.connectCommand(body));
    outgoing.set(targetId, task);
    return task;
  };

  const silence = (deviceId: string) => {
    leaving = { id: deviceId, until: Date.now() + LEAVING_MS };
    send(deviceId, 'set_playing', { playing: false }).catch(() => {});
  };

  /** A tap that could not be delivered: the next sync puts the truth back on screen. */
  const command = (name: ConnectCommandName, payload: object = {}) => {
    const { target } = get();
    if (!target) return;
    send(target.device_id, name, payload)
      .then(() => scheduleSync(250))
      .catch((error) => {
        expectation = null;
        fail(
          statusOf(error) === 409 ? `«${target.name}» не в сети` : 'Команда не дошла до устройства',
        );
        scheduleSync(0);
      });
  };

  const currentSession = (): PlaybackSession | null => {
    const { queue, index, position, isPlaying, shuffle, repeat, currentTrack, remote } =
      player.getState();
    if (!currentTrack) return null;
    const known = queue[index] ? { queue, index } : { queue: [currentTrack], index: 0 };
    return {
      ...known,
      position: remote ? clockPosition() : position,
      playing: isPlaying,
      shuffle,
      repeat,
    };
  };

  /** What the other devices see. A device that only controls has nothing of its own. */
  const heartbeat = (): ConnectPlayerState => {
    const { remote, volume, duration } = player.getState();
    const session = remote ? null : currentSession();
    const base = {
      volume,
      // A browser refuses to start sound before the first tap on the page.
      audio_ready: !WEB || localStartedAt > 0,
      updated_at: Date.now(),
    };
    if (!session) return { ...base, track: null, queue: [], playing: false, position: 0 };
    const described = describeSession(session, HEARTBEAT_BYTES);
    return { ...described, ...base, duration: duration || described.duration };
  };

  /* ---------- mirroring the target ---------- */

  const show = (state: ConnectPlayerState, position: number) => {
    const store = player.getState();
    const known = (track: PlayableTrack) => {
      const id = trackIdentity(track);
      const shown = store.currentTrack;
      return catalog.get(id) ?? (shown && trackIdentity(shown) === id ? shown : track);
    };
    const current = state.track ? known(fromConnectTrack(state.track, state.entrypoint)) : null;
    let queue = (state.queue ?? []).map((track) => known(fromConnectTrack(track, state.entrypoint)));
    if (current && queue.length === 0) queue = [current];
    // The same list must stay the same array, or every screen that shows it redraws.
    const same =
      queue.length === store.queue.length &&
      queue.every((track, i) => trackIdentity(track) === trackIdentity(store.queue[i]));
    if (same) queue = store.queue;
    const index = current
      ? queue.findIndex((track) => trackIdentity(track) === trackIdentity(current))
      : -1;
    const duration = Number(state.duration) || current?.duration || 0;
    clock = { position, at: Date.now(), duration, playing: !!state.playing };
    player.setState({
      queue,
      index: Math.max(0, index),
      currentTrack: current && index >= 0 ? queue[index] : current,
      isPlaying: !!state.playing,
      isBuffering: false,
      playbackError: null,
      position: clockPosition(),
      duration,
      shuffle: !!state.shuffle,
      repeat: repeatOf(state),
      // The radio goes on only while the other device plays what it was given.
      waveActive: store.waveActive && !!current && catalog.has(trackIdentity(current)),
    });
    if (state.volume !== undefined) set({ targetVolume: Number(state.volume) || 0 });
  };

  const fulfilled = (state: ConnectPlayerState, patch: ConnectPlayerState, position: number) =>
    (patch.track === undefined ||
      (!!state.track &&
        trackIdentity(fromConnectTrack(state.track, state.entrypoint)) === patch.track?.file_url)) &&
    (patch.playing === undefined || !!state.playing === patch.playing) &&
    (patch.shuffle === undefined || !!state.shuffle === patch.shuffle) &&
    (patch.repeat_mode === undefined || repeatOf(state) === patch.repeat_mode) &&
    (patch.volume === undefined || Math.abs((state.volume ?? 1) - patch.volume) < 0.03) &&
    (patch.position === undefined || Math.abs(position - clockPosition()) < 4);

  /** Shows the target's own report, unless it has not caught up with a command yet. */
  const mirror = (device: ConnectDevice, serverTime: number) => {
    const state = device.state ?? {};
    const position =
      (Number(state.position) || 0) +
      (state.playing ? reportAge(device.last_seen_at, serverTime) : 0);
    if (expectation) {
      if (Date.now() < expectation.until && !fulfilled(state, expectation.patch, position)) {
        show({ ...state, ...expectation.patch }, clockPosition());
        return;
      }
      expectation = null;
    }
    show(state, position);
  };

  /** Shows the result of a command before the other device confirms it. */
  const expect = (patch: ConnectPlayerState, ms = EXPECT_MS) => {
    const now = Date.now();
    const pending = expectation && now < expectation.until ? expectation.patch : {};
    expectation = { patch: { ...pending, ...patch }, until: now + ms };
    const store = player.getState();
    const { target, targetVolume } = get();
    const position = patch.position ?? clockPosition();
    show(
      {
        entrypoint: target?.state?.entrypoint,
        track: store.currentTrack ? toConnectTrack(store.currentTrack) : null,
        queue: store.queue.map(toConnectTrack),
        playing: store.isPlaying,
        duration: patch.track ? patch.track.duration : store.duration,
        shuffle: store.shuffle,
        repeat_mode: store.repeat,
        volume: targetVolume,
        ...expectation.patch,
      },
      position,
    );
  };

  const remember = (tracks: PlayableTrack[]) => {
    catalog = new Map(tracks.map((track) => [trackIdentity(track), track]));
  };

  const loadPayload = (session: PlaybackSession, device: ConnectDevice) => {
    const volume = Number(device.state?.volume);
    return {
      ...describeSession(session, COMMAND_BYTES),
      autoplay: session.playing,
      // Every device keeps its own loudness; without this the site would apply ours.
      ...(Number.isFinite(volume) ? { volume } : {}),
    };
  };

  const expectSession = (session: PlaybackSession) => {
    remember(session.queue);
    player.setState({ queue: session.queue, index: session.index });
    const track = toConnectTrack(session.queue[session.index]);
    expect(
      {
        track,
        queue: session.queue.map(toConnectTrack),
        entrypoint: 'library',
        playing: session.playing,
        position: session.position,
        shuffle: session.shuffle,
        repeat_mode: session.repeat,
      },
      EXPECT_LOAD_MS,
    );
  };

  /** The neighbour appears at once; with shuffle on only the other device knows it. */
  const step = (delta: 1 | -1) => {
    const { queue, index, shuffle } = player.getState();
    const restart = delta === -1 && clockPosition() > 3;
    const track = queue[index + delta];
    if (restart) expect({ position: 0 });
    else if (track && !shuffle) expect({ track: toConnectTrack(track), position: 0, playing: true });
    command(delta === 1 ? 'next' : 'previous');
  };

  const output: RemoteOutput = {
    load: (session) => {
      const { target } = get();
      if (!target) return;
      const payload = loadPayload(session, target);
      expectSession(session);
      command('load', payload);
    },
    setPlaying: (playing) => {
      expect({ playing });
      command('set_playing', { playing });
    },
    seek: (position) => {
      expect({ position });
      if (seekTimer) clearTimeout(seekTimer);
      seekTimer = setTimeout(() => command('seek', { position }), 120);
    },
    next: () => step(1),
    previous: () => step(-1),
    setShuffle: (value) => {
      expect({ shuffle: value });
      command('set_shuffle', { value });
    },
    setRepeat: (mode) => {
      expect({ repeat_mode: mode });
      command('set_repeat', { mode, value: mode !== 'off' });
    },
  };

  const tick = () => {
    if (!clock.playing) return;
    const store = player.getState();
    const position = clockPosition();
    player.setState({ position });
    const last = store.index + 1 >= store.queue.length;
    if (store.waveActive && last && !store.waveLoading && clock.duration - position < 2) store.next();
  };

  /* ---------- which device plays ---------- */

  const attach = (device: ConnectDevice) => {
    expectation = null;
    if (leaving?.id === device.device_id) leaving = null;
    remember(player.getState().queue);
    player.setState({ remote: output });
    player.getState().releaseOutput();
    set({ target: device, targetVolume: Number(device.state?.volume ?? 1) });
    if (!tickTimer) tickTimer = setInterval(tick, TICK_MS);
  };

  /** Playback stays on screen, paused, ready to go on from this device. */
  const detach = () => {
    if (!get().target) return;
    const position = clockPosition();
    expectation = null;
    clock = STOPPED;
    if (tickTimer) clearInterval(tickTimer);
    tickTimer = null;
    player.setState({ remote: null, isPlaying: false, isBuffering: false, position });
    set({ target: null });
  };

  const follow = (device: ConnectDevice, serverTime: number) => {
    attach(device);
    mirror(device, serverTime);
  };

  const onDevices = (devices: ConnectDevice[], serverTime: number) => {
    const previousSync = lastSyncAt;
    const before = wasPlaying;
    lastSyncAt = Date.now();
    wasPlaying = new Set(devices.filter((d) => d.state?.playing).map((d) => d.device_id));
    set({ devices, online: true });

    // Once it reports silence it has caught up, and its next song is a new one.
    const left = devices.find((d) => d.device_id === leaving?.id);
    if (!left?.state?.playing || (leaving && Date.now() >= leaving.until)) leaving = null;
    const playing = devices.filter((d) => d.state?.playing && d.device_id !== leaving?.id);
    const started = playing.find((d) => !before?.has(d.device_id));
    const { target } = get();

    if (target) {
      const device = devices.find((d) => d.device_id === target.device_id);
      if (!device) {
        detach();
        fail(`«${target.name}» отключилось, можно продолжить здесь`);
        return;
      }
      set({ target: device });
      // Somebody moved the music on from the device this one was following.
      const moved = started && started.device_id !== device.device_id ? started : null;
      if (moved && !device.state?.playing && !expectation) follow(moved, serverTime);
      else mirror(device, serverTime);
      return;
    }

    if (held) return;
    if (!player.getState().isPlaying) {
      if (playing[0]) follow(playing[0], serverTime);
    } else if (started) {
      // Two devices make sound: the one that was started last keeps it.
      if (localStartedAt > previousSync) silence(started.device_id);
      else follow(started, serverTime);
    }
  };

  /* ---------- talking to the server ---------- */

  const body = () => ({
    device_id: get().deviceId ?? '',
    name: DEVICE_NAME,
    client_type: CLIENT_TYPE,
    state: heartbeat(),
    ack_ids: Array.from(acknowledged).slice(0, 50),
  });

  const sync = async (current: number) => {
    if (syncing) return;
    syncing = true;
    try {
      // Commands belong to the poll below: taking them here too would run each one twice.
      const { data } = await apiService.connectSync({ ...body(), ack_ids: [] });
      if (run !== current) return;
      const { deviceId } = get();
      onDevices(
        (data.devices ?? []).filter((device) => device.device_id !== deviceId),
        data.server_time,
      );
    } catch {
      if (run === current) set({ online: false });
    } finally {
      syncing = false;
    }
  };

  // A phone in a pocket that plays nothing has no reason to keep the radio on.
  const asleep = () =>
    !WEB &&
    AppState.currentState !== 'active' &&
    (!player.getState().isPlaying || !!player.getState().remote);

  const scheduleSync = (delay: number) => {
    if (syncTimer) clearTimeout(syncTimer);
    const current = run;
    syncTimer = setTimeout(async () => {
      if (!asleep()) await sync(current);
      if (run !== current) return;
      const busy = !!get().target || player.getState().isPlaying;
      scheduleSync(busy ? BUSY_SYNC_MS : IDLE_SYNC_MS);
    }, delay);
  };

  const apply = async ({ command: name, payload = {}, sender_device_id: sender }: ConnectCommand) => {
    const { target } = get();
    if (held && name !== 'set_volume') return;
    if (name === 'load') {
      const state = payload as ConnectPlayerState & { autoplay?: boolean };
      if (!state.track) return;
      const track = fromConnectTrack(state.track, state.entrypoint);
      const rows = (state.queue ?? []).map((row) => fromConnectTrack(row, state.entrypoint));
      const found = rows.findIndex((row) => trackIdentity(row) === trackIdentity(track));
      if (target) {
        detach();
        if (target.device_id !== sender) silence(target.device_id);
      }
      leaving = { id: sender, until: Date.now() + LEAVING_MS };
      player.getState().loadSession({
        queue: found >= 0 ? rows : [track, ...rows],
        index: Math.max(0, found),
        position: Number(state.position) || 0,
        playing: state.autoplay !== false,
        shuffle: !!state.shuffle,
        repeat: repeatOf(state),
      });
      return;
    }
    // Having handed the music over, the target tells this device to be quiet. It already is.
    if (target?.device_id === sender) return;
    const store = player.getState();
    switch (name) {
      case 'next':
        store.next();
        break;
      case 'previous':
        store.previous();
        break;
      case 'set_playing':
        store.setPlaying(!!payload.playing);
        break;
      case 'seek':
        store.seekTo(Math.max(0, Number(payload.position) || 0));
        break;
      case 'set_volume':
        get().setVolume(Number(payload.volume) || 0);
        break;
      case 'set_shuffle':
        if (store.shuffle !== !!payload.value) store.toggleShuffle();
        break;
      case 'set_repeat': {
        const repeat = repeatOf({ repeat_mode: payload.mode, repeat: payload.value });
        if (store.remote) store.remote.setRepeat(repeat);
        else player.setState({ repeat });
        break;
      }
    }
  };

  const poll = async (current: number) => {
    let failures = 0;
    while (run === current) {
      if (asleep()) {
        await wait(2000);
        continue;
      }
      const startedAt = Date.now();
      const request = body();
      try {
        const { data } = await apiService.connectPoll(request);
        if (run !== current) return;
        request.ack_ids.forEach((id) => acknowledged.delete(id));
        failures = 0;
        const commands = data.commands ?? [];
        for (const item of commands) {
          if (!applied.has(item.id)) {
            applied.add(item.id);
            await apply(item).catch(() => {});
          }
          acknowledged.add(item.id);
        }
        if (commands.length > 0) scheduleSync(150);
        // The server holds an empty poll; a proxy that does not would turn this into a flood.
        else if (Date.now() - startedAt < 1000) await wait(1000);
      } catch (error) {
        if (run !== current) return;
        if (statusOf(error) === 401) {
          get().stop();
          return;
        }
        failures += 1;
        await wait(Math.min(10_000, 500 * 2 ** failures));
      }
    }
  };

  // The others learn about a new track or a pause at once, not at the next heartbeat.
  player.subscribe((state, previous) => {
    if (state.remote) return;
    if (state.isPlaying && !previous.isPlaying) localStartedAt = Date.now();
    if (get().deviceId === null) return;
    if (
      state.isPlaying !== previous.isPlaying ||
      state.currentTrack !== previous.currentTrack ||
      state.shuffle !== previous.shuffle ||
      state.repeat !== previous.repeat
    ) {
      scheduleSync(150);
    }
  });

  AppState.addEventListener('change', (state) => {
    if (state === 'active' && get().deviceId !== null) scheduleSync(0);
  });

  return {
    enabled: true,
    online: false,
    deviceId: null,
    deviceName: DEVICE_NAME,
    devices: [],
    target: null,
    targetVolume: 1,
    connectingId: null,
    error: null,

    start: async () => {
      if (get().deviceId !== null) return;
      const current = ++run;
      const saved = await AsyncStorage.getItem(ENABLED_KEY).catch(() => null);
      const enabled = saved !== '0';
      const deviceId = await readDeviceId();
      if (run !== current) return;
      set({ enabled });
      if (!enabled) return;
      wasPlaying = null;
      lastSyncAt = 0;
      set({ deviceId, error: null });
      await sync(current);
      if (run !== current) return;
      scheduleSync(IDLE_SYNC_MS);
      void poll(current);
    },

    stop: () => {
      run += 1;
      if (syncTimer) clearTimeout(syncTimer);
      detach();
      acknowledged.clear();
      set({ deviceId: null, online: false, devices: [], connectingId: null, error: null });
    },

    setEnabled: async (enabled) => {
      set({ enabled });
      await AsyncStorage.setItem(ENABLED_KEY, enabled ? '1' : '0').catch(() => {});
      if (enabled) await get().start();
      else get().stop();
    },

    refresh: () => {
      set({ error: null });
      if (get().deviceId !== null) scheduleSync(0);
    },

    select: async (deviceId) => {
      const { target, devices, connectingId } = get();
      if (connectingId || deviceId === (target?.device_id ?? null)) return;
      set({ error: null });
      const session = currentSession();

      if (deviceId === null) {
        if (!target) return;
        const { waveActive } = player.getState();
        detach();
        silence(target.device_id);
        if (session) player.getState().loadSession(session);
        player.setState({ waveActive });
        return;
      }

      const device = devices.find((item) => item.device_id === deviceId);
      if (!device) return;
      if (held) {
        fail('Во время совместного прослушивания звук остаётся на этом устройстве');
        return;
      }
      if (session?.playing && device.client_type !== 'desktop' && device.state?.audio_ready === false) {
        fail(`Один раз нажмите Play на «${device.name}»: браузер ещё не разрешил там звук`);
        return;
      }
      set({ connectingId: deviceId });
      try {
        if (session) await send(deviceId, 'load', loadPayload(session, device));
        // The old output falls silent only after the new one has taken the music.
        const latest = currentSession();
        attach(device);
        if (target) silence(target.device_id);
        if (latest) expectSession(latest);
        else mirror(device, Date.now() / 1000);
        scheduleSync(400);
      } catch (error) {
        fail(
          statusOf(error) === 409
            ? `«${device.name}» не в сети`
            : `Не удалось подключиться к «${device.name}»`,
        );
        scheduleSync(0);
      } finally {
        set({ connectingId: null });
      }
    },

    setVolume: (value) => {
      const volume = Math.max(0, Math.min(1, value));
      if (!get().target) {
        player.getState().setVolume(volume);
        return;
      }
      expect({ volume });
      if (volumeTimer) clearTimeout(volumeTimer);
      volumeTimer = setTimeout(() => command('set_volume', { volume }), 120);
    },

    hold: (value) => {
      held = value;
      const { target } = get();
      if (!value || !target) return;
      detach();
      silence(target.device_id);
    },
  };
});
