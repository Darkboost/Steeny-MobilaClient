import { api } from '@/services/api';

export function absoluteUrl(path?: string | null): string | undefined {
  const raw = path?.trim();
  if (!raw) return undefined;
  if (raw.startsWith('http://') || raw.startsWith('https://')) return raw;
  if (raw.startsWith('//')) return `https:${raw}`;
  const base = (api.defaults.baseURL || '').replace(/\/$/, '');
  const p = raw.startsWith('/') ? raw : `/${raw}`;
  return `${base}${p}`;
}

/**
 * Resolves a `file_url` into something an `<audio>` element can play.
 * External catalog rows store provider pointers (`sc:123`, `yt:abc`, `ya:456`)
 * which the backend proxies through authenticated stream routes; a raw pointer
 * passed straight to the player is what triggers `NotSupportedError` on web.
 * Returns null when there is nothing playable at all.
 */
export function streamUrl(file?: string | null): string | null {
  const raw = file?.trim();
  if (!raw) return null;
  if (raw.startsWith('sc:')) {
    return absoluteUrl(`/api/soundcloud/stream/${encodeURIComponent(raw.slice(3))}`) ?? null;
  }
  if (raw.startsWith('yt:')) {
    return absoluteUrl(`/api/ytmusic/stream/${encodeURIComponent(raw.slice(3))}`) ?? null;
  }
  if (raw.startsWith('ya:')) {
    return absoluteUrl(`/api/yandex/stream/${encodeURIComponent(raw.slice(3))}`) ?? null;
  }
  return absoluteUrl(raw) ?? null;
}

/**
 * True when a row can offer a music-video clip. Only YouTube-backed pointers
 * carry a video id, which the player resolves through `/api/ytmusic/videostream`
 * and shows as the camera toggle.
 */
export function hasVideo(track: { fileUrl?: string | null; key?: string | null }): boolean {
  return (track.fileUrl?.startsWith('yt:') ?? false) || (track.key?.startsWith('yt:') ?? false);
}
