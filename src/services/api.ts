import { create, AxiosInstance, InternalAxiosRequestConfig } from 'axios';
import { DEFAULT_BASE_URL } from '@/constants/config';
import { getBaseUrl, resolveBaseUrl } from './baseUrl';
import { getCsrfToken } from './session';

export { getBaseUrl, loadCachedBaseUrl, resolveBaseUrl } from './baseUrl';

export const api: AxiosInstance = create({
  baseURL: DEFAULT_BASE_URL,
  timeout: 60000,
  withCredentials: true,
  headers: {
    'Accept': 'application/json',
    'Content-Type': 'application/json',
  },
});

const UNSAFE_METHODS = new Set(['post', 'put', 'patch', 'delete']);

api.interceptors.request.use(async (config: InternalAxiosRequestConfig) => {
  const base = getBaseUrl();
  config.baseURL = base.endsWith('/') ? base : `${base}/`;
  // `absoluteUrl`/`streamUrl` build media URLs from `api.defaults`, so keep it
  // pointing at the host that was actually resolved.
  api.defaults.baseURL = base;

  // axios serialises FormData to JSON when the request carries the default
  // JSON Content-Type, which silently drops the uploaded file. Dropping the
  // header here lets the native layer attach the multipart boundary instead.
  if (typeof FormData !== 'undefined' && config.data instanceof FormData) {
    config.headers.delete('Content-Type');
  }

  // Every unsafe /api/ call is CSRF-protected server side; without this header
  // all writes fail with 403 before reaching the handler.
  if (UNSAFE_METHODS.has(config.method?.toLowerCase() ?? '')) {
    const token = await getCsrfToken();
    if (token) {
      config.headers.set('X-CSRF-Token', token);
    }
  }

  return config;
});

api.interceptors.response.use(
  (response) => response,
  async (error) => {
    // The CSRF token is rotated with the session, so a single stale copy
    // fails the next write. Refresh it once and replay the original request.
    const config = error?.config as InternalAxiosRequestConfig | undefined;
    const status = error?.response?.status;

    // No HTTP response at all means the host itself is unreachable — the usual
    // case when the carrier blocks the Cloudflare domain. Re-probe once and, if
    // another candidate answers, replay the request against it.
    // `resolveBaseUrl` debounces bursts, so several failed calls share one sweep.
    if (!error?.response && config && !config.headers.get('X-Host-Retry')) {
      const previous = getBaseUrl();
      const next = await resolveBaseUrl(true).catch(() => previous);
      if (next && next !== previous) {
        config.headers.set('X-Host-Retry', '1');
        return api.request(config);
      }
    }

    if (status === 403 && config && !config.headers.get('X-CSRF-Retry')) {
      const code = error?.response?.data?.code;
      if (code === 'csrf_failed') {
        config.headers.set('X-CSRF-Retry', '1');
        // Imported lazily: auth.ts depends on this module, so a top-level
        // import would create a require cycle.
        const { authService } = await import('./auth');
        const fresh = await authService.refreshCsrfToken();
        if (fresh) {
          config.headers.set('X-CSRF-Token', fresh);
          return api.request(config);
        }
      }
    }

    // The session is gone (cookie expired, backend switched, logout elsewhere).
    // Without this the cached user keeps the guard happy and every screen
    // shows a generic error instead of the login form.
    if (status === 401) {
      try {
        const { useAuthStore } = await import('@/store/authStore');
        if (useAuthStore.getState().user) {
          useAuthStore.setState({ user: null, initialized: true });
        }
      } catch {
        /* auth store is best-effort here */
      }
    }

    return Promise.reject(error);
  },
);
