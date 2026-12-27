import { useIsFocused } from 'expo-router';
import { useEffect, useState } from 'react';
import { AppState } from 'react-native';
import { clipSource, findClip, type ClipQuality, type ClipSource } from '@/services/clips';
import { usePlayerStore } from '@/store/playerStore';
import type { PlayableTrack } from '@/types';

interface Loaded {
  key: string;
  attempt: number;
  /** `null`: the track has no clip. */
  id: string | null;
  source: ClipSource | null;
  quality: ClipQuality | null;
  failed?: boolean;
}

/** True while this screen is on top and the app is open. */
export function useOnScreen(): boolean {
  const focused = useIsFocused();
  const [foreground, setForeground] = useState(() => AppState.currentState !== 'background');
  useEffect(() => {
    const subscription = AppState.addEventListener('change', (state) =>
      setForeground(state !== 'background'),
    );
    return () => subscription.remove();
  }, []);
  return focused && foreground;
}

/**
 * The music video of the track. The light copy comes first and is enough for the
 * montage; watching the whole clip then brings a sharper one in its place.
 */
export function useClip(track: PlayableTrack | null, enabled: boolean, sharp: boolean) {
  const [attempt, setAttempt] = useState(0);
  const [state, setState] = useState<Loaded | null>(null);
  const loaded = state && state.key === track?.key && state.attempt === attempt ? state : null;

  const wanted: ClipQuality | null = !track || !enabled
    ? null
    : !loaded
      ? 360
      : sharp && loaded.quality === 360
        ? 720
        : null;

  useEffect(() => {
    if (!track || !wanted) return;
    let cancelled = false;
    const { key } = track;
    (async () => {
      try {
        const id = await findClip(track, track.duration || usePlayerStore.getState().duration);
        const source = id && !cancelled ? await clipSource(id, wanted) : null;
        if (!cancelled) setState({ key, attempt, id, source, quality: source && wanted });
      } catch {
        if (cancelled) return;
        // Without the sharper copy the light one goes on.
        setState((previous) =>
          wanted === 720 && previous?.key === key
            ? { ...previous, quality: 720 }
            : { key, attempt, id: null, source: null, quality: null, failed: true },
        );
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [track, wanted, attempt]);

  return {
    id: loaded?.id ?? null,
    source: loaded?.source ?? null,
    searching: Boolean(track) && enabled && !loaded,
    failed: Boolean(loaded?.failed),
    retry: () => setAttempt((n) => n + 1),
  };
}
