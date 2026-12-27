import { Platform } from 'react-native';
import { resolveBaseUrl } from './api';
import { setCsrfToken } from './session';
import { USER_AGENT } from '@/constants/config';

const CSRF_META = /<meta[^>]+name=["']csrf-token["'][^>]*content=["']([^"']+)["']/i;
const CSRF_INPUT = /<input[^>]+name=["']_csrf_token["'][^>]*value=["']([^"']+)["']/i;

const extractCsrf = (html: string): string | null => {
  const meta = html.match(CSRF_META);
  if (meta) return meta[1].trim();
  const input = html.match(CSRF_INPUT);
  if (input) return input[1].trim();
  return null;
};

const resolveUrl = async (path: string): Promise<string> => {
  const base = await resolveBaseUrl();
  return `${base.replace(/\/$/, '')}${path}`;
};

/**
 * The token is scraped from a page's HTML with raw `fetch`, which bypasses
 * the axios host-fallback interceptor. If the current host is unreachable —
 * a blocked Cloudflare domain on mobile data — re-probe once and retry against
 * whichever host answers.
 */
const fetchWithHostRetry = async (path: string, init: RequestInit): Promise<Response | null> => {
  try {
    return await fetch(await resolveUrl(path), init);
  } catch {
    const next = await resolveBaseUrl(true).catch(() => null);
    if (!next) return null;
    try {
      return await fetch(`${next.replace(/\/$/, '')}${path}`, init);
    } catch {
      return null;
    }
  }
};

/**
 * `User-Agent` is a forbidden header name in browsers, so only native builds
 * send it. Everything else must carry the session cookie or the backend
 * treats the request as anonymous.
 */
const browserSafeHeaders = (extra?: Record<string, string>): Record<string, string> => ({
  ...(Platform.OS === 'web' ? {} : { 'User-Agent': USER_AGENT }),
  ...extra,
});

const fetchCsrfToken = async (path: string): Promise<string | null> => {
  const res = await fetchWithHostRetry(path, {
    method: 'GET',
    credentials: 'include',
    headers: browserSafeHeaders({ Accept: 'text/html' }),
  });

  if (!res || !res.ok) return null;

  const token = extractCsrf(await res.text());
  if (!token) return null;

  await setCsrfToken(token);
  return token;
};

export const authService = {
  /** Re-reads the token from the current page; used after a 403 on a write. */
  refreshCsrfToken: () => fetchCsrfToken('/home'),

  logout: async () => {
    const token = await (await import('./session')).getCsrfToken();
    try {
      await fetch(await resolveUrl('/logout'), {
        method: 'POST',
        credentials: 'include',
        headers: browserSafeHeaders({
          'Content-Type': 'application/x-www-form-urlencoded',
          ...(token ? { 'X-CSRF-Token': token } : {}),
        }),
        body: token ? `_csrf_token=${encodeURIComponent(token)}` : '',
      });
    } catch {
      // The local session is cleared regardless: a failed request must not
      // leave the user stuck in a signed-in shell.
    }
    await setCsrfToken(null);
  },
};