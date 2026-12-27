import { Platform } from 'react-native';

import { api } from './api';
import { authService } from './auth';
import { apiService } from './endpoints';
import { createPkcePair } from '@/utils/pkce';
import type { User } from '@/types';

/**
 * "Sign in through your browser" (RFC 8628 device grant with PKCE).
 *
 * The backend hands out a one-time device code and a short user code. The
 * client opens the verification page in the system browser, the user approves
 * it there, and only then is the device code exchanged for a session token.
 * The token is immediately traded for the normal cookie session, so the rest
 * of the app keeps using the same cookie and CSRF plumbing.
 */

const CLIENT_NAME = 'Steeny Mobile';
const CLIENT_VERSION = '1.0';

export type ClientLinkStatus =
  | 'pending'
  | 'approved'
  | 'denied'
  | 'expired'
  | 'claimed'
  | 'invalid';

export class ClientLinkError extends Error {
  readonly code: string;

  constructor(message: string, code = 'failed') {
    super(message);
    this.name = 'ClientLinkError';
    this.code = code;
  }
}

export interface ClientLinkCode {
  userCode: string;
  verificationUrl: string;
  expiresIn: number;
}

interface StartedLink extends ClientLinkCode {
  deviceCode: string;
  verifier: string;
  interval: number;
}

export interface ClientLinkLoginOptions {
  /** Called once the browser URL is ready, before polling starts. */
  onCode: (code: ClientLinkCode) => void | Promise<void>;
  signal?: AbortSignal;
}

const sleep = (ms: number, signal?: AbortSignal) =>
  new Promise<void>((resolve, reject) => {
    if (signal?.aborted) {
      reject(new ClientLinkError('Отменено', 'cancelled'));
      return;
    }
    let timer: ReturnType<typeof setTimeout>;
    const onAbort = () => {
      clearTimeout(timer);
      reject(new ClientLinkError('Отменено', 'cancelled'));
    };
    timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    signal?.addEventListener('abort', onAbort, { once: true });
  });

const toLinkError = (
  error: any,
  fallback: string,
  fallbackCode = 'failed',
): ClientLinkError => {
  if (error instanceof ClientLinkError) return error;
  const data = error?.response?.data;
  const raw = typeof data?.error === 'string' ? data.error : '';
  const message = raw && raw !== 'Unauthorized' ? raw : fallback;
  const code = typeof data?.code === 'string' ? data.code : fallbackCode;
  return new ClientLinkError(message, code);
};

const startLink = async (): Promise<StartedLink> => {
  const { verifier, challenge } = await createPkcePair();
  let data: any;
  try {
    const res = await api.post('/api/client/auth/start', {
      code_challenge: challenge,
      client_name: CLIENT_NAME,
      client_version: CLIENT_VERSION,
      platform: Platform.OS,
    });
    data = res.data ?? {};
  } catch (error) {
    throw toLinkError(error, 'Не удалось начать вход через браузер', 'start_failed');
  }

  const deviceCode = typeof data.device_code === 'string' ? data.device_code : '';
  const userCode = typeof data.user_code === 'string' ? data.user_code : '';
  const verificationUrl =
    typeof data.verification_url === 'string' ? data.verification_url : '';
  if (!deviceCode || !userCode || !verificationUrl) {
    throw new ClientLinkError('Сервер вернул неполный ответ', 'start_failed');
  }

  return {
    deviceCode,
    verifier,
    userCode,
    verificationUrl,
    expiresIn: Number(data.expires_in) || 600,
    interval: Number(data.interval) || 2,
  };
};

export const loginWithClientLink = async ({
  onCode,
  signal,
}: ClientLinkLoginOptions): Promise<User> => {
  const started = await startLink();
  await onCode({
    userCode: started.userCode,
    verificationUrl: started.verificationUrl,
    expiresIn: started.expiresIn,
  });

  let intervalMs = Math.max(1000, started.interval * 1000);
  let deadline = Date.now() + started.expiresIn * 1000;

  for (;;) {
    if (signal?.aborted) throw new ClientLinkError('Отменено', 'cancelled');
    if (Date.now() >= deadline) {
      throw new ClientLinkError('Время ожидания истекло. Попробуйте снова.', 'expired');
    }
    await sleep(intervalMs, signal);

    let data: any;
    try {
      const res = await api.post(
        '/api/client/auth/poll',
        { device_code: started.deviceCode },
        { signal },
      );
      data = res.data ?? {};
    } catch (error: any) {
      if (signal?.aborted) throw new ClientLinkError('Отменено', 'cancelled');
      const status = error?.response?.status;
      if (status === 400 || status === 404) {
        throw new ClientLinkError('Запрос устарел. Попробуйте войти снова.', 'invalid');
      }
      if (status === 429) {
        const retryAfter = Number(error?.response?.headers?.['retry-after']);
        intervalMs = Number.isFinite(retryAfter) && retryAfter > 0 ? retryAfter * 1000 : 5000;
        continue;
      }
      // A dropped poll is harmless: keep the request alive with a backoff.
      intervalMs = Math.min(intervalMs * 2, 10000);
      continue;
    }

    if (typeof data.expires_in === 'number') {
      deadline = Date.now() + data.expires_in * 1000;
    }
    if (typeof data.interval === 'number') {
      intervalMs = Math.max(1000, data.interval * 1000);
    }

    const status = data.status as ClientLinkStatus;
    if (status === 'approved') break;
    if (status === 'denied') {
      throw new ClientLinkError('Вход отклонён в браузере', 'denied');
    }
    if (status === 'expired') {
      throw new ClientLinkError('Время ожидания истекло. Попробуйте снова.', 'expired');
    }
    if (status === 'invalid' || status === 'claimed') {
      throw new ClientLinkError('Запрос уже использован. Попробуйте снова.', 'invalid');
    }
  }

  let token = '';
  try {
    const res = await api.post(
      '/api/client/auth/exchange',
      {
        device_code: started.deviceCode,
        code_verifier: started.verifier,
      },
      { signal },
    );
    token = typeof res.data?.token === 'string' ? res.data.token : '';
  } catch (error) {
    throw toLinkError(error, 'Не удалось завершить вход', 'exchange_failed');
  }
  if (!token) {
    throw new ClientLinkError('Сервер не выдал токен. Попробуйте снова.', 'exchange_failed');
  }

  try {
    // Turns the bearer token into the same cookie session the site uses, then refreshes CSRF so writes work immediately after login.
    await api.post(
      '/api/client/auth/session',
      {},
      { headers: { Authorization: `Bearer ${token}` }, signal },
    );
    await authService.refreshCsrfToken();
    const me = await apiService.me();
    return me.data;
  } catch (error) {
    if (signal?.aborted) throw new ClientLinkError('Отменено', 'cancelled');
    throw toLinkError(error, 'Не удалось установить сессию. Попробуйте снова.', 'session_failed');
  }
};
