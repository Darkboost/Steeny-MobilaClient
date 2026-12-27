import { useEffect, useRef } from 'react';
import { useAuthStore } from '@/store/authStore';
import { usePlayerStore } from '@/store/playerStore';
import { apiService } from '@/services/endpoints';

const TICK_MS = 1000;
const HEARTBEAT_EVERY_TICKS = 15;
// Backend requires 16..80 chars of [A-Za-z0-9_-].
const clientId = `rn-${Math.random().toString(36).slice(2)}${Date.now().toString(36)}`;

/**
 * Sends the cumulative app + listening totals the stats counters live on.
 *
 * The backend stores per-client totals and credits only the unseen delta, so
 * we must report monotonically growing totals for the lifetime of the process
 * rather than per-tick increments (which would be capped to a few heartbeats
 * and look like the app opened every time).
 */
export function useHeartbeat() {
  const userId = useAuthStore((s) => s.user?.id);
  const appSeconds = useRef(0);
  const listeningSeconds = useRef(0);
  const sinceSend = useRef(0);

  useEffect(() => {
    if (!userId) return;

    // Totals are per account: carrying them over would credit the whole
    // previous session to the next user on its first heartbeat.
    appSeconds.current = 0;
    listeningSeconds.current = 0;
    sinceSend.current = 0;

    const id = setInterval(() => {
      appSeconds.current += TICK_MS / 1000;
      // Music on another device is counted by that device.
      const { isPlaying, remote } = usePlayerStore.getState();
      if (isPlaying && !remote) {
        listeningSeconds.current += TICK_MS / 1000;
      }
      sinceSend.current += 1;
      if (sinceSend.current < HEARTBEAT_EVERY_TICKS) return;
      sinceSend.current = 0;
      void apiService
        .heartbeat({
          client_id: clientId,
          app_seconds: appSeconds.current,
          listening_seconds: listeningSeconds.current,
        })
        .catch(() => {});
    }, TICK_MS);

    return () => clearInterval(id);
  }, [userId]);
}