import { useCallback, useEffect, useRef, useState } from 'react';
import { getBaseUrl } from '@/services/api';

export type ServerState = 'checking' | 'online' | 'offline';

export interface ServerStatus {
  state: ServerState;
  latencyMs: number | null;
  httpCode: number | null;
  url: string;
}

const PROBE_INTERVAL_MS = 15000;

export const useServerStatus = (active: boolean): ServerStatus => {
  const [status, setStatus] = useState<ServerStatus>({
    state: 'checking',
    latencyMs: null,
    httpCode: null,
    url: '',
  });

  const inFlight = useRef(false);
  const mounted = useRef(true);

  useEffect(() => {
    mounted.current = true;
    return () => {
      mounted.current = false;
    };
  }, []);

  const check = useCallback(async () => {
    if (inFlight.current) return;
    inFlight.current = true;

    try {
      const url = await getBaseUrl();
      const started = Date.now();

      const base = url.replace(/\/$/, '');
      const controller = new AbortController();
      const timer = setTimeout(() => controller.abort(), 6000);

      let code: number | null = null;
      let reachable = false;
      let sessionWorks = false;
      let latencyMs: number | null = null;

      try {
        const res = await fetch(`${base}/api/init`, {
          method: 'GET',
          signal: controller.signal,
          headers: { Accept: 'application/json' },
        });
        code = res.status;
        reachable = res.status < 500;
        // Measure the actual probe, not the follow-up session check.
        latencyMs = Date.now() - started;

        if (reachable) {
          // A live TCP/HTTP peer is not the same as a working session. If
          // cookies or headers are broken, every real call fails even though
          // the probe succeeds.
          const me = await fetch(`${base}/api/me`, {
            method: 'GET',
            signal: controller.signal,
            credentials: 'include',
            headers: { Accept: 'application/json' },
          });
          // 200 = logged in, 401 = session reached the server intact.
          sessionWorks = me.status === 200 || me.status === 401;
        }
      } catch {
        sessionWorks = false;
      } finally {
        clearTimeout(timer);
      }

      if (!mounted.current) return;

      setStatus({
        state: sessionWorks ? 'online' : 'offline',
        latencyMs: reachable ? latencyMs : null,
        httpCode: code,
        url,
      });
    } finally {
      inFlight.current = false;
    }
  }, []);

  useEffect(() => {
    if (!active) return;

    check();

    const timer = setInterval(check, PROBE_INTERVAL_MS);
    return () => clearInterval(timer);
  }, [active, check]);

  return status;
};

export const describeServerStatus = (status: ServerStatus): { label: string; hint: string } => {
  if (status.state === 'checking') {
    return { label: 'Проверяю...', hint: 'Запрос к серверу' };
  }

  if (status.state === 'online') {
    const parts: string[] = [];
    if (status.latencyMs !== null) parts.push(`${status.latencyMs} мс`);
    if (status.httpCode !== null) parts.push(`HTTP ${status.httpCode}`);
    return { label: 'Подключено', hint: parts.join(' · ') };
  }

  if (status.httpCode !== null) {
    if (status.httpCode === 400) {
      return {
        label: 'Хост не доверен',
        hint: 'Добавьте адрес в TRUSTED_HOSTS бэкенда',
      };
    }

    if (status.httpCode >= 500) {
      return { label: 'Ошибка сервера', hint: `HTTP ${status.httpCode}` };
    }

    // The peer answered, so the address and network are fine. The failure is
    // in the session layer: cookies dropped, or the proxy lost them.
    return {
      label: 'Ответ есть, сессия не проходит',
      hint: 'Проверьте cookies / адрес прокси',
    };
  }

  return { label: 'Нет соединения', hint: 'Сервер недоступен' };
};