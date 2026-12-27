import type { PlaybackSession } from '@/store/playerStore';
import type { ConnectPlayerState, ConnectTrack, PlayableTrack } from '@/types';

/** The server's limits are 64 KB for a heartbeat and 256 KB for a command. */
export const HEARTBEAT_BYTES = 56 * 1024;
export const COMMAND_BYTES = 220 * 1024;
const QUEUE_LIMIT = 120;

const POINTER = /^(sc|yt|ya):(.+)$/;
const ENTRYPOINTS = { sc: 'soundcloud', yt: 'ytmusic', ya: 'yandex' } as const;
const PREFIXES: Record<string, 'sc' | 'yt' | 'ya'> = { soundcloud: 'sc', ytmusic: 'yt', yandex: 'ya' };

const numeric = (value: unknown): number | undefined =>
  value !== null && value !== undefined && /^\d+$/.test(String(value)) ? Number(value) : undefined;

/** The same recording has one identity on every device, whatever row it came from. */
export const trackIdentity = (track: Pick<PlayableTrack, 'fileUrl' | 'key'>): string =>
  track.fileUrl || track.key;

export const toConnectTrack = (track: PlayableTrack): ConnectTrack => {
  const [, prefix, providerId] = POINTER.exec(track.fileUrl) ?? [];
  return {
    id: track.songId ?? providerId ?? track.key,
    song_id: track.songId,
    title: track.title,
    artist: track.artist,
    duration: track.duration,
    cover_url: track.artwork,
    artwork: track.artwork,
    file_url: track.fileUrl,
    ...(prefix ? { [`${prefix}_id`]: providerId } : {}),
  };
};

export const fromConnectTrack = (track: ConnectTrack, entrypoint?: string): PlayableTrack => {
  const own = entrypoint ? PREFIXES[entrypoint] : undefined;
  const pointed =
    (track.sc_id && `sc:${track.sc_id}`) ||
    (track.yt_id && `yt:${track.yt_id}`) ||
    (track.ya_id && `ya:${track.ya_id}`) ||
    (own && track.id ? `${own}:${track.id}` : '');
  const fileUrl = track.file_url || pointed || '';
  const providerId = POINTER.exec(fileUrl)?.[2];
  // `id` is a library song on its own, but a provider id when it repeats the pointer.
  const songId =
    numeric(track.song_id) ??
    (String(track.id) === providerId || own ? undefined : numeric(track.id));
  return {
    key: songId ? `local:${songId}` : fileUrl,
    songId,
    title: track.title || '',
    artist: track.artist || '',
    duration: Number(track.duration) || 0,
    artwork: track.artwork || track.cover_url || null,
    plays: 0,
    fileUrl,
  };
};

/** The site has a separate player for each service; a mixed queue belongs to the library one. */
const entrypointOf = (queue: PlayableTrack[]): string => {
  const prefix = POINTER.exec(queue[0]?.fileUrl ?? '')?.[1] as keyof typeof ENTRYPOINTS | undefined;
  const uniform =
    prefix && queue.every((track) => !track.songId && track.fileUrl.startsWith(`${prefix}:`));
  return uniform ? ENTRYPOINTS[prefix] : 'library';
};

/** Size on the server, which stores JSON with every non-ASCII letter escaped. */
const byteSize = (value: unknown): number => {
  const json = JSON.stringify(value);
  let size = json.length;
  for (let i = 0; i < json.length; i += 1) if (json.charCodeAt(i) > 127) size += 5;
  return size;
};

/** The part of the queue around the current track that fits into one message. */
export const describeSession = (session: PlaybackSession, limit: number): ConnectPlayerState => {
  const { queue, index, position, playing, shuffle, repeat } = session;
  const track = queue[index];
  const entrypoint = entrypointOf(queue);
  const build = (size: number): ConnectPlayerState => {
    const start = Math.max(0, Math.min(index - Math.floor(size / 3), queue.length - size));
    return {
      entrypoint,
      queue_type: PREFIXES[entrypoint] ?? 'current',
      track: track ? toConnectTrack(track) : null,
      queue: queue.slice(start, start + size).map(toConnectTrack),
      playing,
      position,
      duration: track?.duration ?? 0,
      shuffle,
      repeat: repeat !== 'off',
      repeat_mode: repeat,
    };
  };
  let size = Math.min(QUEUE_LIMIT, queue.length);
  let message = build(size);
  while (size > 1 && byteSize(message) > limit) {
    size = Math.max(1, Math.floor(size * 0.75));
    message = build(size);
  }
  return message;
};

export const repeatOf = (state: {
  repeat_mode?: unknown;
  repeat?: unknown;
}): PlaybackSession['repeat'] => {
  const mode = state.repeat_mode;
  if (mode === 'off' || mode === 'all' || mode === 'one') return mode;
  return state.repeat ? 'one' : 'off';
};

/**
 * Seconds since the device described itself, by the server's clock: the phone's
 * own may be minutes off, and a track would seem to jump by as much.
 */
export const reportAge = (lastSeen: string | null, serverTime: number): number => {
  const age = serverTime - Date.parse(lastSeen ?? '') / 1000;
  return age > 0 && age < 60 ? age : 0;
};
