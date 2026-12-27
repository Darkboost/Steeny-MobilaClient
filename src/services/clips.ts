import { Directory, File, FileMode, Paths } from 'expo-file-system';
import { Platform } from 'react-native';
import { api } from '@/services/api';
import { apiService } from '@/services/endpoints';
import type { PlayableTrack } from '@/types';
import { matchRecording } from '@/utils/clipMatch';
import { mediaHeadersFor } from '@/utils/mediaHeaders';
import { absoluteUrl } from '@/utils/url';

const MB = 1024 * 1024;
/** The server hands a video out in pieces of at most this size. */
const PIECE_BYTES = 4 * MB;
const MAX_BYTES = { 360: 32 * MB, 720: 120 * MB };
const CACHE_BYTES = 240 * MB;
const RETRY_MS = 5000;
const TRIES = 3;

export type ClipQuality = keyof typeof MAX_BYTES;

const wait = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));

/* ---------- which video belongs to the track ---------- */

const known = new Map<string, Promise<string | null>>();

const lookUp = async (id: string, query: { title: string; artist: string; duration: number }) => {
  for (let attempt = 1; ; attempt += 1) {
    const { data } = await apiService.ytVideoInfo(id, { ...query });
    const unfinished = data.fallback || data.retryable;
    if (unfinished && attempt < TRIES) {
      await wait(RETRY_MS);
      continue;
    }
    if (!data.video_id || data.video_kind === 'static') return null;
    // The track's own upload counts only when the server knows that it moves.
    const another = data.video_id !== id && !unfinished;
    return another || data.video_kind === 'clip' ? data.video_id : null;
  }
};

const search = async (track: PlayableTrack, duration: number): Promise<string | null> => {
  const query = { title: track.title, artist: track.artist, duration };
  const pointer = [track.fileUrl, track.key].find((value) => value?.startsWith('yt:'));
  if (pointer) return lookUp(pointer.slice(3), query);
  if (!track.artist || !track.title) return null;
  const { data } = await apiService.ytSearch(`${track.artist} ${track.title}`);
  const row = matchRecording(track, duration, data.tracks ?? []);
  if (!row) return null;
  return row.has_clip && row.video_id ? row.video_id : lookUp(row.id, query);
};

/** YouTube id of the track's music video. Asked once per track; a failure may be asked again. */
export const findClip = (track: PlayableTrack, duration: number): Promise<string | null> => {
  const cached = known.get(track.key);
  if (cached) return cached;
  const request = search(track, Math.round(duration));
  known.set(track.key, request);
  request.catch(() => known.delete(track.key));
  return request;
};

/* ---------- the file ---------- */

export interface ClipSource {
  uri: string;
  headers?: Record<string, string>;
}

const directory = () => {
  const folder = new Directory(Paths.cache, 'clips');
  folder.create({ idempotent: true, intermediates: true });
  return folder;
};

/** Drops the oldest clips once they take too much room. */
const tidy = (folder: Directory) => {
  const files = folder
    .list()
    .filter((entry): entry is File => entry instanceof File && entry.name.endsWith('.webm'))
    .sort((a, b) => (b.creationTime ?? 0) - (a.creationTime ?? 0));
  let total = 0;
  for (const file of files) {
    total += file.size;
    if (total > CACHE_BYTES) file.delete();
  }
};

const download = async (url: string, name: string, limit: number): Promise<ClipSource | null> => {
  const folder = directory();
  const ready = new File(folder, `${name}.webm`);
  if (ready.exists) return { uri: ready.uri };

  // One byte tells the length of the whole file.
  const probe = await api.get(url, { headers: { Range: 'bytes=0-0' }, responseType: 'text' });
  const total = Number(/\/(\d+)$/.exec(String(probe.headers['content-range'] ?? ''))?.[1]);
  if (!total || total > limit) return null;

  const headers = await mediaHeadersFor(url);
  const whole = new File(folder, `${name}.part`);
  const piece = new File(folder, `${name}.piece`);
  whole.create({ overwrite: true });
  try {
    const out = whole.open(FileMode.Truncate);
    try {
      for (let offset = 0; offset < total; offset += piece.size) {
        const last = Math.min(total, offset + PIECE_BYTES) - 1;
        await File.downloadFileAsync(url, piece, {
          idempotent: true,
          headers: { ...headers, Range: `bytes=${offset}-${last}` },
        });
        if (!piece.size || offset + piece.size > total) throw new Error('Unexpected piece of a clip');
        const from = piece.open(FileMode.ReadOnly);
        try {
          out.writeBytes(from.readBytes(piece.size));
        } finally {
          from.close();
        }
      }
    } finally {
      out.close();
    }
    whole.rename(`${name}.webm`);
  } catch (error) {
    if (whole.exists) whole.delete();
    throw error;
  } finally {
    if (piece.exists) piece.delete();
  }
  tidy(folder);
  return { uri: new File(folder, `${name}.webm`).uri };
};

const downloads = new Map<string, Promise<ClipSource | null>>();

/**
 * What the video player should open. A phone plays a local copy: its decoder
 * takes the end of a server piece for the end of the clip, and the montage jumps
 * and loops all the time. Browsers ask for the next piece themselves.
 */
export const clipSource = async (id: string, quality: ClipQuality): Promise<ClipSource> => {
  const url = absoluteUrl(`/api/ytmusic/videostream/${encodeURIComponent(id)}?quality=${quality}`)!;
  if (Platform.OS === 'web') return { uri: url };
  const name = `${id}-${quality}`;
  let pending = downloads.get(name);
  if (!pending) {
    pending = download(url, name, MAX_BYTES[quality]).finally(() => downloads.delete(name));
    downloads.set(name, pending);
  }
  const file = await pending;
  if (file) return file;
  if (quality !== 360) throw new Error('The clip is too large to keep');
  // Short moments of a very long video still play straight from the server.
  return { uri: url, headers: await mediaHeadersFor(url) };
};
