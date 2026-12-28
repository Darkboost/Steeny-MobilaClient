import { create } from 'zustand';
import { AppState, Platform } from 'react-native';
import AsyncStorage from '@react-native-async-storage/async-storage';
import TrackPlayer, {
  AppKilledPlaybackBehavior,
  Capability,
  Event as TrackEvent,
  State as TrackState,
  type Track,
} from 'react-native-track-player';
import {
  createAudioPlayer,
  requestNotificationPermissionsAsync,
  setAudioModeAsync,
  type AudioPlayer,
  type AudioSource,
} from 'expo-audio';
import type { PlayableTrack, PlaylistCard } from '@/types';
import { apiService } from '@/services/endpoints';
import { useAuthStore } from '@/store/authStore';
import { absoluteUrl, streamUrl } from '@/utils/url';
import { mediaHeadersFor } from '@/utils/mediaHeaders';

type StatusUpdate = {
  playing?: boolean;
  currentTime?: number;
  duration?: number;
  isBuffering?: boolean;
  isLoaded?: boolean;
  didJustFinish?: boolean;
  error?: string | null;
};

interface PlaybackController {
  play: () => void | Promise<void>;
  pause: () => void;
  seekTo: (seconds: number) => void;
}

/** What a wave is built around; without a seed it follows the listener's own taste. */
export type WaveSeed = { artist: string } | { playlist_id: number };

/** What is playing, whole: enough to carry on from the same second elsewhere. */
export interface PlaybackSession {
  queue: PlayableTrack[];
  index: number;
  position: number;
  playing: boolean;
  shuffle: boolean;
  repeat: 'off' | 'all' | 'one';
}

/** Another device that makes the sound while this one only controls it. */
export interface RemoteOutput {
  load: (session: PlaybackSession) => void;
  setPlaying: (playing: boolean) => void;
  seek: (seconds: number) => void;
  next: () => void;
  previous: () => void;
  setShuffle: (shuffle: boolean) => void;
  setRepeat: (repeat: PlaybackSession['repeat']) => void;
}

interface PlayerState {
  player: PlaybackController | null;
  /**
   * Set while Steeny Connect plays on another device. Every field below then
   * mirrors that device, and every action goes to it instead of the speaker.
   */
  remote: RemoteOutput | null;
  /** Loudness of this device's own playback, 0–1. */
  volume: number;
  queue: PlayableTrack[];
  index: number;
  currentTrack: PlayableTrack | null;
  isPlaying: boolean;
  isBuffering: boolean;
  /** Last playback failure worth showing; cleared on the next successful load. */
  playbackError: string | null;
  shuffle: boolean;
  /** off = advance, all = wrap around, one = loop the current track. */
  repeat: 'off' | 'all' | 'one';
  position: number;
  duration: number;
  /** Local song id -> favourite, so rows can render instantly. */
  favoriteIds: Set<number>;
  /** True while the «Моя волна» radio owns the queue and refills itself. */
  waveActive: boolean;
  waveLoading: boolean;
  waveSource: string;
  /** Artist the running station is built around, if it is one. */
  waveArtist: string | null;

  /** Locally liked track keys (external catalog rows have no numeric songId). */
  localFavoriteKeys: Set<string>;

  ensure: () => PlaybackController;
  setQueue: (
    tracks: PlayableTrack[],
    startIndex?: number,
    source?: 'wave',
    autoplay?: boolean,
  ) => void;
  playAt: (index: number, startPosition?: number) => void;
  toggle: () => void;
  next: () => void;
  previous: () => void;
  toggleShuffle: () => void;
  cycleRepeat: () => void;
  moveInQueue: (from: number, to: number) => void;
  seekTo: (seconds: number) => void;
  setPosition: (seconds: number) => void;
  setDuration: (seconds: number) => void;
  setPlaying: (playing: boolean) => void;
  setBuffering: (buffering: boolean) => void;
  startWave: (seed?: WaveSeed) => Promise<void>;
  hydrateFavorites: () => Promise<void>;
  /** Reload the last track/position left when the app was closed. */
  restorePlayback: () => Promise<void>;
  isFavorite: (songId?: number, key?: string) => boolean;
  toggleFavorite: (songId?: number, key?: string) => Promise<boolean>;
  setVolume: (volume: number) => void;
  /** Silences this device and forgets what it had loaded. */
  releaseOutput: () => void;
  /** Takes over a session that was playing on another device. */
  loadSession: (session: PlaybackSession) => void;
}

/** `sc:` / `yt:` / `ya:` pointers and plain paths alike. */
const pointerFor = (
  provider: string,
  id: string,
  fileUrl?: string | null,
): string | null => {
  switch (provider) {
    case 'soundcloud':
      return id ? `sc:${id}` : null;
    case 'ytmusic':
      return id ? `yt:${id}` : null;
    case 'yandex':
      return id ? `ya:${id}` : null;
    default: {
      const raw = fileUrl?.trim();
      return raw ? raw : null;
    }
  }
};

/** The backend only accepts these shapes as `track_key`. */
const FEEDBACK_KEY = /^(?:song:\d+|(?:sc|yt|ya):[A-Za-z0-9_-]{1,80})$/;

/** Stable key the wave uses for deduplication and `exclude` (mirrors Kotlin). */
export const waveTrackKey = (row: import('@/types').WaveTrack): string => {
  const raw = row.file_url?.trim() ?? '';
  if (/^(?:sc|yt|ya):/.test(raw)) return raw;
  if (row.id !== null && row.id !== undefined && String(row.id) !== '') return `song:${row.id}`;
  return '';
};


const newWavePlayId = () =>
  (Math.random().toString(36).slice(2, 10) + Date.now().toString(36)).slice(0, 40);

/** Keys the wave backend already served; re-requesting them would repeat the queue. */
let waveExcluded: string[] = [];
let wavePlayId = '';
let waveGeneration = 0;
let waveSeed: WaveSeed | undefined;

let sharedPlayer: PlaybackController | null = null;
/** Which queue row the shared player currently holds, if any. */
let loadedTrackKey: string | null = null;
let audioModePromise: Promise<void> | null = null;
let nativeSetupPromise: Promise<void> | null = null;
let nativeListenersAttached = false;
let durationCandidate: { key: string; value: number; since: number } | null = null;

const MEDIA_CAPABILITIES = [
  Capability.Play,
  Capability.Pause,
  Capability.SeekTo,
  Capability.SkipToNext,
  Capability.SkipToPrevious,
];

const nativeController: PlaybackController = {
  play: () => {
    void TrackPlayer.play().catch(() => {});
  },
  pause: () => {
    void TrackPlayer.pause().catch(() => {});
  },
  seekTo: (seconds) => {
    void TrackPlayer.seekTo(seconds).catch(() => {});
  },
};

/** Native media session: real progress, seek and next/prev in the shade. */
const setupNativePlayer = (): Promise<void> => {
  if (Platform.OS === 'web') return Promise.resolve();
  if (!nativeSetupPromise) {
    nativeSetupPromise = (async () => {
      try {
        await TrackPlayer.setupPlayer();
      } catch {
        /* the background service may have set it up already */
      }
      try {
        await TrackPlayer.updateOptions({
          android: {
            appKilledPlaybackBehavior: AppKilledPlaybackBehavior.PausePlayback,
          },
          capabilities: MEDIA_CAPABILITIES,
          notificationCapabilities: MEDIA_CAPABILITIES,
          progressUpdateEventInterval: 1,
        });
      } catch {
        /* optional on platforms without a media notification */
      }
    })();
  }
  return nativeSetupPromise;
};

const nativeTrackFor = (
  track: PlayableTrack,
  uri: string,
  headers?: Record<string, string> | null,
): Track => ({
  id: track.key,
  url: uri,
  title: track.title,
  artist: track.artist,
  duration: track.duration > 0 ? track.duration : undefined,
  artwork: track.artwork ? absoluteUrl(track.artwork) : undefined,
  isLiveStream: false,
  headers: headers ?? undefined,
});

/**
 * Android 13+ hides media controls in the notification shade until POST_NOTIFICATIONS
 * is granted. Without it the shade shows only the foreground-service stop action,
 * which is what users report as "there is just a stop button".
 */
let notificationPermissionRequested = false;
const requestNotificationPermission = () => {
  if (Platform.OS !== 'android' || notificationPermissionRequested) return;
  notificationPermissionRequested = true;
  try {
    void requestNotificationPermissionsAsync().catch(() => {});
  } catch {
    /* older Android versions do not need this */
  }
};

const configureAudioSession = async (): Promise<void> => {
  requestNotificationPermission();
  if (Platform.OS !== 'web') {
    await setupNativePlayer();
    return;
  }
  if (!audioModePromise) {
    audioModePromise = setAudioModeAsync({
      playsInSilentMode: true,
      shouldPlayInBackground: true,
      interruptionMode: 'doNotMix',
    }).catch(() => {
      // A device without background-audio support must still play in the
      // foreground; the next call may retry.
      audioModePromise = null;
    });
  }
  await audioModePromise;
};

// `isLiveStream: false` keeps Media3 from dropping the seek command — without
// it the notification has no progress slider (expo-audio otherwise guesses).
const LOCK_SCREEN_OPTIONS = {
  showSeekBackward: false,
  showSeekForward: false,
  isLiveStream: false,
};

const lockScreenMetadata = (track: PlayableTrack) => ({
  title: track.title,
  artist: track.artist,
  artworkUrl: track.artwork ? absoluteUrl(track.artwork) : undefined,
});

/** Web keeps expo-audio's lock-screen adapter; native uses RNTP's media session. */
const applyLockScreen = (track: PlayableTrack) => {
  if (Platform.OS !== 'web' || !sharedPlayer) return;
  try {
    (sharedPlayer as AudioPlayer).setActiveForLockScreen(
      true,
      lockScreenMetadata(track),
      LOCK_SCREEN_OPTIONS,
    );
  } catch {
    /* lock screen controls are optional */
  }
};

/**
 * Called on every "start playing" path (not just a fresh `playAt`) so a resume
 * after a cold start — which only preloads the track — still configures the
 * background audio session and the lock-screen controls.
 */
const armBackgroundPlayback = async (track: PlayableTrack) => {
  await configureAudioSession();
  applyLockScreen(track);
};

/** Guards async preflights so a slow tap cannot override a newer one. */
let playRequestId = 0;

/**
 * expo-audio's web adapter calls `media.play()` without returning the promise,
 * so a JSON/HTML error body from a stream route surfaces as an uncaught
 * `NotSupportedError` that no try/catch can reach. Probe the content type first
 * and never hand the <audio> element something that is not media.
 */
const isPlayableOnWeb = async (uri: string): Promise<boolean> => {
  if (Platform.OS !== 'web') return true;
  try {
    const res = await fetch(uri, {
      method: 'GET',
      headers: { Range: 'bytes=0-0' },
      credentials: 'include',
    });
    const type = (res.headers.get('content-type') || '').toLowerCase();
    const playable =
      res.ok &&
      (type.startsWith('audio/') ||
        type.startsWith('video/') ||
        type.startsWith('application/octet-stream'));
    try {
      await res.body?.cancel();
    } catch {
      /* the probe already answered */
    }
    return playable;
  } catch {
    return false;
  }
};

/**
 * A queue full of dead provider pointers must not turn one tap into dozens of
 * media errors: only a few consecutive failures are auto-skipped.
 */
let consecutiveErrorSkips = 0;
const MAX_ERROR_SKIPS = 3;

const LOCAL_FAVORITES_KEY = 'steenny_local_favorites';

export const usePlayerStore = create<PlayerState>((set, get) => {
  const sendWaveFeedback = (event: string, trackKey: string) => {
    if (!wavePlayId || !FEEDBACK_KEY.test(trackKey)) return;
    apiService
      .waveFeedback({ play_id: wavePlayId, track_key: trackKey, event })
      .catch(() => {});
  };

  const rememberWaveKeys = (keys: string[]) => {
    for (const key of keys) {
      if (key && !waveExcluded.includes(key)) waveExcluded.push(key);
    }
  };

  /** The radio must never end on its own: fetch another batch at queue end. */
  const refillWave = async () => {
    if (get().waveLoading) return;
    const generation = waveGeneration;
    set({ waveLoading: true });
    try {
      const res = await apiService.wave({ limit: 20, exclude: [...waveExcluded], ...waveSeed });
      // A new wave or a different queue started while this batch was in
      // flight: appending it would hijack what the listener is playing now.
      if (generation !== waveGeneration || !get().waveActive) return;
      const queueKeys = new Set(get().queue.map((t) => t.key));
      // `waveExcluded`/`queueKeys` are snapshots, so a batch that repeats the
      // same track twice still slips through without this local guard.
      const seen = new Set<string>();
      const fresh = res.data.tracks.filter((t) => {
        const key = waveTrackKey(t);
        if (!key) return true;
        if (waveExcluded.includes(key) || queueKeys.has(key) || seen.has(key)) return false;
        seen.add(key);
        return true;
      });
      set({ waveSource: res.data.source });

      const playable = fresh.filter((t) => streamUrl(toPlayable(t).fileUrl)).map((item) => toPlayable(item));
      if (playable.length === 0) {
        set({ waveActive: false, isPlaying: false });
        return;
      }
      rememberWaveKeys(fresh.map(waveTrackKey));
      fresh.forEach((t) => sendWaveFeedback('impression', waveTrackKey(t)));
      set((st) => ({ queue: [...st.queue, ...playable] }));

      const { index, queue } = get();
      if (index + 1 < queue.length) get().playAt(index + 1);
      else set({ waveActive: false, isPlaying: false });
    } catch {
      if (generation === waveGeneration) set({ waveActive: false, isPlaying: false });
    } finally {
      if (generation === waveGeneration) set({ waveLoading: false });
    }
  };

  /** Single status handler for expo-audio (web) and RNTP (native). */
  const handleStatus = (s: StatusUpdate) => {
    // The store shows another device; the last events of this one are history.
    if (get().remote) return;
    if (s.error) {
      const { queue, index, repeat, isPlaying } = get();
      // A preload/restore that failed is not a playback attempt: never walk
      // the queue from it.
      if (!isPlaying) {
        set({ isPlaying: false, isBuffering: false });
        return;
      }
      if (repeat === 'one') {
        set({
          isPlaying: false,
          isBuffering: false,
          playbackError: 'Не удалось воспроизвести трек',
        });
        return;
      }
      const nextIndex = index + 1;
      if (nextIndex < queue.length && consecutiveErrorSkips < MAX_ERROR_SKIPS) {
        consecutiveErrorSkips += 1;
        get().playAt(nextIndex);
      } else {
        consecutiveErrorSkips = 0;
        set({
          isPlaying: false,
          isBuffering: false,
          playbackError: 'Не удалось воспроизвести трек',
        });
      }
      return;
    }

    if ((s.currentTime ?? 0) > 0) consecutiveErrorSkips = 0;

    const current = get();
    const sameLoadedTrack =
      !!current.currentTrack && loadedTrackKey === current.currentTrack.key;
    const nativeDuration =
      typeof s.duration === 'number' && s.duration > 0 ? s.duration : 0;
    let nextDuration =
      nativeDuration > 0
        ? nativeDuration
        : sameLoadedTrack
          ? current.duration
          : 0;
    if (nativeDuration > 0) {
      const knownDuration = sameLoadedTrack ? current.duration : 0;
      const decreased = knownDuration > 0 && nativeDuration < knownDuration - 1;
      const unknown = knownDuration <= 0;
      const behindPosition =
        sameLoadedTrack && current.position > nativeDuration + 2;
      // Стримы иногда сначала отдают короткую транзитную длительность (например 10с),
      // а реальная появляется позже; резкое уменьшение тоже игнорируем до стабилизации.
      const suspiciousTransient =
        behindPosition ||
        (knownDuration > 20 && nativeDuration < Math.max(20, knownDuration * 0.5)) ||
        (knownDuration <= 0 && nativeDuration <= 20);

      if (unknown || decreased) {
        const waitMs = suspiciousTransient ? 5000 : 2000;
        const stableEnough =
          durationCandidate?.key === loadedTrackKey &&
          durationCandidate.value === nativeDuration &&
          Date.now() - durationCandidate.since >= waitMs;

        if (
          durationCandidate?.key !== loadedTrackKey ||
          durationCandidate.value !== nativeDuration
        ) {
          durationCandidate = {
            key: loadedTrackKey ?? '',
            value: nativeDuration,
            since: Date.now(),
          };
        }

        if (suspiciousTransient) {
          nextDuration = knownDuration;
        } else if (stableEnough) {
          durationCandidate = null;
          nextDuration = nativeDuration;
        } else {
          nextDuration = knownDuration;
        }
      } else {
        durationCandidate = null;
        nextDuration = nativeDuration;
      }
    }

    // A pause / buffer event arrives without a timestamp: keep the clock where
    // it had progressed to instead of snapping back to the last 1 s progress event.
    const paused = s.playing === false && s.currentTime === undefined && current.isPlaying;
    set({
      isPlaying: s.playing ?? current.isPlaying,
      position: s.currentTime ?? (paused ? playbackPositionNow() : current.position),
      duration: nextDuration,
      isBuffering: s.isBuffering ?? false,
      ...(s.playing ? { playbackError: null } : {}),
    });

    if (s.didJustFinish) {
      const { repeat, index } = get();
      if (repeat === 'one') {
        get().playAt(index);
      } else {
        get().next();
      }
    }
  };

  return {
    player: null,
    remote: null,
    volume: 1,
    queue: [],
    index: -1,
    currentTrack: null,
    isPlaying: false,
    isBuffering: false,
    playbackError: null,
    shuffle: false,
    repeat: 'off',
    position: 0,
    duration: 0,
    favoriteIds: new Set<number>(),
    localFavoriteKeys: new Set<string>(),
    waveActive: false,
    waveLoading: false,
    waveSource: '',
    waveArtist: null,

    ensure: () => {
      if (sharedPlayer) {
        set({ player: sharedPlayer });
        return sharedPlayer;
      }

      if (Platform.OS !== 'web') {
        sharedPlayer = nativeController;
        set({ player: sharedPlayer });
        void setupNativePlayer().then(() => {
          if (nativeListenersAttached) return;
          nativeListenersAttached = true;
          TrackPlayer.addEventListener(TrackEvent.PlaybackProgressUpdated, (event) => {
            handleStatus({ currentTime: event.position, duration: event.duration });
          });
          TrackPlayer.addEventListener(TrackEvent.PlaybackState, (event) => {
            handleStatus({
              playing: event.state === TrackState.Playing,
              isBuffering:
                event.state === TrackState.Buffering || event.state === TrackState.Loading,
            });
          });
          TrackPlayer.addEventListener(TrackEvent.PlaybackQueueEnded, () => {
            handleStatus({ didJustFinish: true });
          });
          TrackPlayer.addEventListener(TrackEvent.PlaybackError, () => {
            handleStatus({ error: 'Не удалось воспроизвести трек' });
          });
        });
        return sharedPlayer;
      }

      const instance = createAudioPlayer();
      instance.volume = get().volume;
      sharedPlayer = instance;
      instance.addListener('playbackStatusUpdate', (status) => handleStatus(status as StatusUpdate));
      set({ player: instance });
      return instance;
    },

    setQueue: (tracks, startIndex = 0, source, autoplay = true) => {
      const { remote, shuffle, repeat } = get();
      if (remote) {
        if (tracks.length === 0) return;
        set({ waveActive: source === 'wave' });
        remote.load({
          queue: tracks,
          index: Math.max(0, Math.min(startIndex, tracks.length - 1)),
          position: 0,
          playing: autoplay,
          shuffle,
          repeat,
        });
        return;
      }
      if (tracks.length === 0) {
        set({
          queue: [],
          index: -1,
          currentTrack: null,
          isPlaying: false,
          position: 0,
          duration: 0,
          waveActive: source === 'wave',
        });
        return;
      }
      const safeIndex = Math.max(0, Math.min(startIndex, tracks.length - 1));
      const track = tracks[safeIndex];
      set({
        queue: tracks,
        index: safeIndex,
        duration: track.duration,
        waveActive: source === 'wave',
        ...(autoplay
          ? {}
          : { currentTrack: track, position: 0, isPlaying: false }),
      });
      if (autoplay) get().playAt(safeIndex);
    },

    playAt: async (index, startPosition = 0) => {
      const { queue, remote, shuffle, repeat } = get();
      const track = queue[index];
      if (!track) return;
      if (remote) {
        remote.load({ queue, index, position: startPosition, playing: true, shuffle, repeat });
        return;
      }
      const requestId = ++playRequestId;

      const uri = streamUrl(track.fileUrl);
      if (!uri) {
        // One dead row must never halt playback: step over it.
        for (let i = index + 1; i < queue.length; i += 1) {
          if (streamUrl(queue[i].fileUrl)) {
            get().playAt(i);
            return;
          }
        }
        set({ isPlaying: false, playbackError: 'Не удалось воспроизвести трек' });
        return;
      }

      if (!(await isPlayableOnWeb(uri))) {
        if (requestId !== playRequestId) return;
        // A stream route that answers JSON/HTML cannot be decoded by <audio>.
        if (consecutiveErrorSkips >= MAX_ERROR_SKIPS) {
          consecutiveErrorSkips = 0;
          set({ isPlaying: false, playbackError: 'Не удалось воспроизвести трек' });
          return;
        }
        consecutiveErrorSkips += 1;
        for (let i = index + 1; i < queue.length; i += 1) {
          if (streamUrl(queue[i].fileUrl)) {
            get().playAt(i);
            return;
          }
        }
        set({ isPlaying: false, playbackError: 'Не удалось воспроизвести трек' });
        return;
      }
      if (requestId !== playRequestId) return;
      // The queue was replaced while the probe ran (a new wave, a different
      // album): the captured row is stale.
      if (get().queue[index]?.key !== track.key) return;

      const headers = await mediaHeadersFor(uri);
      if (requestId !== playRequestId) return;
      if (get().queue[index]?.key !== track.key) return;

      await configureAudioSession();
      if (requestId !== playRequestId) return;
      if (get().queue[index]?.key !== track.key) return;

      const player = get().ensure();
      try {
        if (Platform.OS === 'web') {
          const source: AudioSource = headers ? { uri, headers } : { uri };
          (player as AudioPlayer).replace(source);
        } else {
          await TrackPlayer.load(nativeTrackFor(track, uri, headers));
        }
        loadedTrackKey = track.key;
        if (startPosition > 0) player.seekTo(startPosition);
        applyLockScreen(track);
        if (Platform.OS !== 'web') {
          await TrackPlayer.play();
        } else {
          const p = player.play() as any;
          if (p && typeof p.catch === 'function') await p.catch(() => {});
        }
        if (requestId !== playRequestId) return;
      } catch {
        if (requestId !== playRequestId) return;
        loadedTrackKey = null;
        // Media resource not suitable for this platform (e.g. unresolved
        // provider pointer on web). Skip to the next playable track.
        for (let i = index + 1; i < queue.length; i += 1) {
          if (streamUrl(queue[i].fileUrl)) {
            get().playAt(i);
            return;
          }
        }
        set({ isPlaying: false, playbackError: 'Не удалось воспроизвести трек' });
        return;
      }

      set({
        index,
        currentTrack: track,
        isPlaying: true,
        playbackError: null,
        position: startPosition,
        duration: track.duration,
      });
      consecutiveErrorSkips = 0;

      if (track.songId) {
        // Fire and forget: a failed counter must not interrupt playback.
        apiService.registerPlay(track.songId).catch(() => {});
      }
      if (get().waveActive) sendWaveFeedback('qualified', track.key);
    },

    toggle: () => {
      const { player, currentTrack, index, isPlaying, remote } = get();
      if (remote) {
        remote.setPlaying(!isPlaying);
        return;
      }
      // Restored on web without a source (or a fresh install): the first tap
      // must actually start the row instead of flipping a flag on a silent
      // player.
      if (!isPlaying && currentTrack && loadedTrackKey !== currentTrack.key) {
        get().playAt(index, get().position);
        return;
      }
      const target = player ?? get().ensure();
      if (isPlaying) {
        target.pause();
        set({ isPlaying: false });
      } else {
        if (currentTrack) void armBackgroundPlayback(currentTrack);
        target.play();
        set({ isPlaying: true });
      }
    },

    next: () => {
      const { queue, index, shuffle, repeat, waveActive, remote } = get();
      if (remote) {
        // Only this device knows how to continue the radio it started.
        if (waveActive && index + 1 >= queue.length) refillWave();
        else remote.next();
        return;
      }
      if (!queue.length) return;

      // Shuffle must not strand the radio on already-played rows: the wave
      // refills itself at the end of the queue instead.
      if (shuffle && !waveActive && queue.length > 1) {
        // Never reshuffle onto the track that just ended.
        let pick = Math.floor(Math.random() * (queue.length - 1));
        if (pick >= index) pick += 1;
        get().playAt(pick);
        return;
      }

      const nextIndex = index + 1;
      if (nextIndex >= queue.length) {
        if (waveActive) {
          refillWave();
          return;
        }
        if (repeat === 'all') {
          get().playAt(0);
          return;
        }
        // Pause explicitly: a bare `isPlaying: false` leaves the native player
        // running, so it would keep advancing past the end of the queue.
        const player = get().player;
        player?.pause();
        player?.seekTo(0);
        set({ isPlaying: false });
        return;
      }
      get().playAt(nextIndex);
    },

    previous: () => {
      const { index, position, queue, shuffle, waveActive, remote } = get();
      if (remote) {
        remote.previous();
        return;
      }
      // Match the desktop client: restart the track unless already near the top.
      if (position > 3) {
        get().seekTo(0);
        return;
      }
      if (shuffle && !waveActive && queue.length > 1) {
        let pick = Math.floor(Math.random() * (queue.length - 1));
        if (pick >= index) pick += 1;
        get().playAt(pick);
        return;
      }
      const prevIndex = index - 1;
      if (prevIndex >= 0) get().playAt(prevIndex);
      else get().seekTo(0);
    },

    toggleShuffle: () => {
      const { remote, shuffle } = get();
      if (remote) remote.setShuffle(!shuffle);
      else set({ shuffle: !shuffle });
    },

    cycleRepeat: () => {
      const { remote, repeat: current } = get();
      const repeat = current === 'off' ? 'all' : current === 'all' ? 'one' : 'off';
      if (remote) remote.setRepeat(repeat);
      else set({ repeat });
    },

    moveInQueue: (from, to) => {
      const { queue, index, currentTrack, remote } = get();
      // Connect has no command for this: only the playing device can do it.
      if (remote) return;
      if (from === to || from < 0 || from >= queue.length || to < 0 || to >= queue.length) return;
      const next = [...queue];
      const [moved] = next.splice(from, 1);
      next.splice(to, 0, moved);
      // Keep playing the same track: the current index follows the item.
      const newIndex = currentTrack
        ? next.findIndex((t) => t.key === currentTrack.key)
        : -1;
      set({ queue: next, index: newIndex >= 0 ? newIndex : index });
    },

    seekTo: (seconds) => {
      const { player, currentTrack, remote } = get();
      if (remote) {
        remote.seek(seconds);
        return;
      }
      // Seeking a player that never loaded a source (web restore) is a no-op
      // at best and a native error at worst; keep the logical position only.
      if (player && currentTrack && loadedTrackKey === currentTrack.key) {
        player.seekTo(seconds);
      }
      set({ position: seconds });
    },

    setPosition: (seconds) => set({ position: seconds }),
    setDuration: (seconds) => set({ duration: seconds }),
    setPlaying: (playing) => {
      const { player, currentTrack, index, isPlaying, remote } = get();
      if (playing === isPlaying) return;
      if (remote) {
        remote.setPlaying(playing);
        return;
      }
      if (playing) {
        if (!player || !currentTrack || loadedTrackKey !== currentTrack.key) {
          get().playAt(index, get().position);
          return;
        }
        void armBackgroundPlayback(currentTrack);
        player.play();
      } else {
        player?.pause();
      }
      set({ isPlaying: playing });
    },
    setBuffering: (buffering) => set({ isBuffering: buffering }),

    startWave: async (seed) => {
      // A fresh radio session must not inherit the previous session's
      // exclusions, and must win over a refill that is still in flight.
      waveGeneration += 1;
      const generation = waveGeneration;
      waveExcluded = [];
      set({ waveLoading: true });
      try {
        const res = await apiService.wave({ limit: 20, exclude: [], ...seed });
        if (generation !== waveGeneration) return;
        const tracks = res.data.tracks;
        const playable = tracks.filter((t) => streamUrl(toPlayable(t).fileUrl)).map((item) => toPlayable(item));
        if (playable.length === 0) {
          set({ waveSource: 'none' });
          return;
        }

        wavePlayId = newWavePlayId();
        rememberWaveKeys(tracks.map(waveTrackKey));
        tracks.forEach((t) => sendWaveFeedback('impression', waveTrackKey(t)));
        waveSeed = seed;
        set({
          waveSource: res.data.source,
          waveArtist: seed && 'artist' in seed ? seed.artist : null,
        });
        get().setQueue(playable, 0, 'wave');
      } catch {
        if (generation === waveGeneration) set({ waveSource: 'error' });
      } finally {
        if (generation === waveGeneration) set({ waveLoading: false });
      }
    },

    hydrateFavorites: async () => {
      // Capture the session so a slow response cannot leak the previous
      // account's likes onto a freshly logged-in one.
      const userId = useAuthStore.getState().user?.id;
      try {
        const res = await apiService.favorites();
        if (useAuthStore.getState().user?.id !== userId) return;
        set({ favoriteIds: new Set(res.data.map((song) => song.id)) });
      } catch {
        /* favourites are cosmetic here */
      }
    },

    restorePlayback: async () => {
      try {
        const raw = await AsyncStorage.getItem(PLAYBACK_STORAGE_KEY);
        if (!raw) return;
        const data = JSON.parse(raw) as PersistedPlayback;
        const track = data.currentTrack;
        // Connect may already show what plays on another device.
        if (!track || get().remote || get().currentTrack) return;
        const queue = data.queue?.length ? data.queue : [track];
        const index = Math.max(0, Math.min(data.index ?? 0, queue.length - 1));
        set({
          queue,
          index,
          currentTrack: track,
          position: data.position ?? 0,
          duration: track.duration,
          shuffle: !!data.shuffle,
          repeat: data.repeat ?? 'off',
          isPlaying: false,
        });
        // Preload the decoder at the saved position without starting playback,
        // so the first tap on play resumes where the listener left off. Web
        // skips it: loading a provider URL the browser cannot decode only
        // produces a media error before the listener asked for anything.
        const uri = streamUrl(track.fileUrl);
        if (uri && Platform.OS !== 'web') {
          try {
            const headers = await mediaHeadersFor(uri);
            await configureAudioSession();
            if (get().remote) return;
            get().ensure();
            await TrackPlayer.load(nativeTrackFor(track, uri, headers));
            await TrackPlayer.seekTo(data.position ?? 0);
            loadedTrackKey = track.key;
          } catch {
            /* an unreachable stream just leaves the row paused */
          }
        }
      } catch {
        /* a corrupt snapshot must never block startup */
      }
    },

    isFavorite: (songId, key) => {
      if (songId && get().favoriteIds.has(songId)) return true;
      if (key && get().localFavoriteKeys.has(key)) return true;
      return false;
    },

    toggleFavorite: async (songId, key) => {
      // External catalog track: no numeric songId -> store locally only.
      if (!songId && key) {
        const next = new Set(get().localFavoriteKeys);
        const was = next.has(key);
        if (was) next.delete(key);
        else next.add(key);
        set({ localFavoriteKeys: next });
        try {
          await AsyncStorage.setItem(LOCAL_FAVORITES_KEY, JSON.stringify([...next]));
        } catch {
          /* persistence best-effort */
        }
        return !was;
      }

      if (!songId) return false;
      const wasFavorite = get().favoriteIds.has(songId);

      // Optimistic: the row must flip immediately, then reconcile.
      const next = new Set(get().favoriteIds);
      if (wasFavorite) next.delete(songId);
      else next.add(songId);
      set({ favoriteIds: next });

      try {
        if (wasFavorite) {
          await apiService.removeFavorite(songId);
          try {
            const playlists = await apiService.playlists();
            const fav = playlists.data.find((p) => p.name === 'Понравившиеся');
            if (fav) await apiService.removeSongFromPlaylist(fav.id, songId);
          } catch {
            /* плейлист понравившихся — косметика, не прерываем лайк */
          }
        } else {
          await apiService.addFavorite(songId);
          // Авто-попадание в плейлист «Понравившиеся».
          try {
            const playlists = await apiService.playlists();
            let fav = playlists.data.find((p) => p.name === 'Понравившиеся');
            if (!fav) {
              const created = await apiService.createPlaylist('Понравившиеся');
              fav = { ...created.data, name: 'Понравившиеся', song_count: 0, is_default: false, is_public: false, created_at: null, owner_name: null, access_role: 'owner', is_owner: true, can_edit: true, is_saved: true, member_count: 0, cover_url: null, folder_id: null } as PlaylistCard;
            }
            await apiService.addSongToPlaylist(fav.id, songId);
          } catch {
            /* плейлист понравившихся — косметика, не прерываем лайк */
          }
        }
        return !wasFavorite;
      } catch {
        const revert = new Set(get().favoriteIds);
        if (wasFavorite) revert.add(songId);
        else revert.delete(songId);
        set({ favoriteIds: revert });
        return wasFavorite;
      }
    },

    setVolume: (value) => {
      const volume = Math.max(0, Math.min(1, value));
      set({ volume });
      if (!sharedPlayer) return;
      if (Platform.OS === 'web') (sharedPlayer as AudioPlayer).volume = volume;
      else void TrackPlayer.setVolume(volume).catch(() => {});
    },

    releaseOutput: () => {
      // Also cancels a track that is still on its way to the player.
      playRequestId += 1;
      loadedTrackKey = null;
      if (!sharedPlayer) return;
      // On a phone this also takes the stale track out of the notification shade.
      if (Platform.OS === 'web') sharedPlayer.pause();
      else void TrackPlayer.reset().catch(() => {});
    },

    loadSession: ({ queue, index, position, playing, shuffle, repeat }) => {
      const track = queue[index];
      if (!track) return;
      get().releaseOutput();
      set({
        queue,
        index,
        currentTrack: track,
        position,
        duration: track.duration,
        isPlaying: false,
        playbackError: null,
        shuffle,
        repeat,
        waveActive: false,
      });
      if (playing) get().playAt(index, position);
    },
  };
});

/** Native progress events arrive once a second; allow one interval plus slack. */
const CLOCK_EXTRAPOLATION_S = 1.25;

let clockPosition = usePlayerStore.getState().position;
let clockAt = Date.now();
let clockPlaying = usePlayerStore.getState().isPlaying;
let clockTrack = usePlayerStore.getState().currentTrack?.key ?? null;

usePlayerStore.subscribe((state) => {
  const track = state.currentTrack?.key ?? null;
  if (
    state.position !== clockPosition ||
    state.isPlaying !== clockPlaying ||
    track !== clockTrack
  ) {
    clockPosition = state.position;
    clockAt = Date.now();
    clockPlaying = state.isPlaying;
    clockTrack = track;
  }
});

/**
 * Playback time between progress events: while playing, the last reported
 * position is carried on with the wall clock. Mirrors the web player's
 * `singerTime`, capped so a stalled stream cannot run away.
 */
export function playbackPositionNow(): number {
  const state = usePlayerStore.getState();
  if (!state.isPlaying || state.isBuffering) return state.position;
  const elapsed = Math.max(0, (Date.now() - clockAt) / 1000);
  return clockPosition + Math.min(CLOCK_EXTRAPOLATION_S, elapsed);
}

const PLAYBACK_STORAGE_KEY = 'steeny_playback_state';

interface PersistedPlayback {
  queue: PlayableTrack[];
  index: number;
  currentTrack: PlayableTrack | null;
  position: number;
  duration: number;
  shuffle: boolean;
  repeat: 'off' | 'all' | 'one';
}

let persistTimer: ReturnType<typeof setTimeout> | null = null;

const writePlayback = async () => {
  const s = usePlayerStore.getState();
  if (!s.currentTrack) return;
  try {
    const payload: PersistedPlayback = {
      queue: s.queue,
      index: s.index,
      currentTrack: s.currentTrack,
      position: s.position,
      duration: s.duration,
      shuffle: s.shuffle,
      repeat: s.repeat,
    };
    await AsyncStorage.setItem(PLAYBACK_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    /* persistence is best-effort */
  }
};

const flushPlayback = () => {
  if (persistTimer) {
    clearTimeout(persistTimer);
    persistTimer = null;
  }
  void writePlayback();
};

// The status stream ticks several times a second, so a raw write per change
// would hammer storage. Debouncing keeps "close the app, reopen it" accurate
// without the churn.
usePlayerStore.subscribe(() => {
  if (persistTimer) return;
  persistTimer = setTimeout(() => {
    persistTimer = null;
    void writePlayback();
  }, 2000);
});

// Leaving the app is the one moment the debounce would lose the last few
// seconds, so write immediately when it goes to the background.
AppState.addEventListener('change', (state) => {
  if (state === 'background' || state === 'inactive') flushPlayback();
});

// Make the session background-capable from app start, so even the very first
// resumed track is not paused by the OS the moment the app is minimized.
if (Platform.OS !== 'web') void configureAudioSession();

// Hydrate locally-liked external track keys (best-effort, fire and forget).
void (async () => {
  try {
    const raw = await AsyncStorage.getItem(LOCAL_FAVORITES_KEY);
    if (raw) {
      const arr = JSON.parse(raw) as string[];
      usePlayerStore.setState({ localFavoriteKeys: new Set(arr) });
    }
  } catch {
    /* local favorites are cosmetic */
  }
})();

/** Maps any backend row shape onto what the player needs. */
export const toPlayable = (
  row:
    | import('@/types').Song
    | import('@/types').BlendedTrack
    | import('@/types').ProviderTrack
    | import('@/types').WaveTrack
    | import('@/types').FavoriteTrack,
  preferredProvider?: string,
): PlayableTrack => {
  if ('providers' in row) {
    const playable = (p: import('@/types').ProviderTrack) =>
      pointerFor(p.provider, p.id, p.file_url) !== null;
    // Array#map passes the index as the second argument, so only accept a
    // real provider key here.
    const preferred = typeof preferredProvider === 'string' ? preferredProvider : null;
    const chosen =
      (preferred
        ? row.providers.find((p) => p.provider === preferred && playable(p))
        : undefined) ??
      row.providers.find((p) => p.provider === row.default_provider && playable(p)) ??
      row.providers.find(playable);

    const chosenDuration = chosen?.duration ?? 0;
    const chosenPlays = chosen?.plays ?? 0;
    return {
      key: row.key,
      title: chosen?.title || row.title,
      artist: chosen?.artist || row.artist,
      duration: chosenDuration > 0 ? chosenDuration : row.duration,
      artwork: (chosen?.artwork || row.artwork) || null,
      plays: chosenPlays > 0 ? chosenPlays : row.plays,
      fileUrl: chosen ? pointerFor(chosen.provider, chosen.id, chosen.file_url) ?? '' : '',
      songId:
        chosen?.provider === 'local' && /^\d+$/.test(chosen.id) ? Number(chosen.id) : undefined,
      artistName: chosen?.artist || undefined,
    };
  }

  if ('is_wave' in row || 'provider' in row) {
    const wave = row as import('@/types').WaveTrack;
    const raw = wave.file_url?.trim() ?? '';
    const pointerLike = /^(?:sc|yt|ya):/.test(raw);
    const provider = wave.provider ?? 'local';
    // Local rows keep their media path; external rows fall back to a pointer
    // built from the provider + id when the backend sent no file_url.
    const fileUrl = raw || (!/^(?:local|wave)$/.test(provider) ? pointerFor(provider, wave.id, '') : '');
    const key = waveTrackKey(wave) || `wave:${wave.id}`;
    const isLocal = !pointerLike && provider === 'local';
    return {
      key,
      title: wave.title,
      artist: wave.artist,
      duration: wave.duration,
      artwork:
        wave.artwork ||
        (wave as unknown as { cover_url?: string }).cover_url ||
        null,
      plays: wave.plays,
      fileUrl: fileUrl ?? '',
      songId:
        isLocal && wave.id != null && /^\d+$/.test(String(wave.id)) ? Number(wave.id) : undefined,
      artistName: wave.artist,
    };
  }

  const song = row as import('@/types').Song & { play_count?: number };
  return {
    key: `local:${song.id}`,
    songId: song.id,
    title: song.title,
    artist: song.artist,
    duration: song.duration,
    artwork: song.cover_url,
    plays: song.plays ?? song.play_count ?? 0,
    fileUrl: song.file_url,
  };
};
