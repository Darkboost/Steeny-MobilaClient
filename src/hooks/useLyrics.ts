import { useEffect, useMemo, useRef, useState } from 'react';
import { apiService } from '@/services/endpoints';
import { usePlayerStore } from '@/store/playerStore';
import type { LyricaSyncResponse, LyricsResponse, LyricsSource, PlayableTrack } from '@/types';
import { errorText } from '@/utils/errors';
import { AUTO_ID, hasText, lyricsQuery, mergeTexts, type SyncedLine } from '@/utils/lyrics';

const POLL_MS = 4000;

interface Sync {
  status: 'idle' | 'queued' | 'processing' | 'error';
  progress?: number;
  error?: string;
  /** `false` once the server says its synchronizer is off. */
  available: boolean;
}

interface Found {
  query: string;
  loading: boolean;
  error: string | null;
  items: LyricsSource[];
}

/**
 * Every text of one track: the server's best match, the other services, what
 * listeners chose and what was found by hand. Lives as long as the track does,
 * so mount it with the track's key.
 */
export function useLyrics(track: PlayableTrack, active: boolean) {
  const requested = useRef(false);
  const [primary, setPrimary] = useState<LyricsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [sources, setSources] = useState<LyricsSource[]>([]);
  const [sourcesLoading, setSourcesLoading] = useState(true);
  const [choices, setChoices] = useState<LyricsSource[]>([]);
  const [picked, setPicked] = useState<LyricsSource[]>([]);
  const [pickedId, setPickedId] = useState<LyricsSource['id'] | null>(null);
  const [found, setFound] = useState<Found | null>(null);
  /** Timings that Lyrica made for one of the texts. */
  const [timed, setTimed] = useState<{ id: LyricsSource['id']; lines: SyncedLine[]; name: string } | null>(null);
  const [sync, setSync] = useState<Sync>({ status: 'idle', available: true });
  const searchId = useRef(0);
  const alive = useRef(true);

  const query = () => lyricsQuery(track, usePlayerStore.getState().duration);

  useEffect(() => {
    alive.current = true;
    return () => {
      alive.current = false;
    };
  }, []);

  useEffect(() => {
    if (!active || requested.current) return;
    requested.current = true;
    const params = lyricsQuery(track, usePlayerStore.getState().duration);
    const identity = { title: track.title, artist: track.artist };
    apiService
      .lyrics(params)
      .then(({ data }) => alive.current && setPrimary(data))
      .catch(() => {})
      .finally(() => alive.current && setLoading(false));
    apiService
      .lyricsSources(params)
      .then(({ data }) => alive.current && setSources(data.sources ?? []))
      .catch(() => {})
      .finally(() => alive.current && setSourcesLoading(false));
    apiService
      .lyricsChoices(identity)
      .then(({ data }) => alive.current && setChoices(data.texts ?? []))
      .catch(() => {});
    // Only learns whether somebody already asked for timings: nothing starts by itself.
    apiService
      .lyricaStatus(params)
      .then(({ data }) => {
        if (alive.current) setSync({ ...progressOf(data), available: data.available !== false });
      })
      .catch(() => {});
  }, [active, track]);

  const texts = useMemo(
    () => mergeTexts(primary ? [{ ...primary, id: AUTO_ID }] : [], sources, picked, choices),
    [primary, sources, picked, choices],
  );

  const shown = useMemo(() => {
    const chosen = texts.find((text) => text.id === pickedId) ?? texts.find((text) => text.mine);
    if (chosen) return chosen;
    if (loading) return null;
    return (
      texts.find((text) => text.id === AUTO_ID) ??
      texts.find((text) => text.synced?.length) ??
      texts[0] ??
      null
    );
  }, [texts, pickedId, loading]);

  const lines: SyncedLine[] | null = shown?.synced?.length
    ? shown.synced
    : shown && timed?.id === shown.id
      ? timed.lines
      : null;

  const pending = sync.status === 'queued' || sync.status === 'processing';
  const shownId = shown?.id;

  // The server drops a job nobody asks about, so it is asked until it is done.
  useEffect(() => {
    if (!pending || shownId === undefined) return;
    let timer: ReturnType<typeof setTimeout>;
    const params = lyricsQuery(track, usePlayerStore.getState().duration);
    const ask = async () => {
      try {
        const { data } = await apiService.lyricaStatus(params);
        if (!alive.current) return;
        if (data.status === 'done' && data.synced?.length) {
          setTimed({ id: shownId, lines: data.synced, name: data.name || 'Lyrica' });
          setSync({ status: 'idle', available: true });
          return;
        }
        setSync({ ...progressOf(data), available: true });
      } catch {
        /* a lost answer is not a failed job */
      }
      timer = setTimeout(ask, POLL_MS);
    };
    timer = setTimeout(ask, POLL_MS);
    return () => clearTimeout(timer);
  }, [pending, shownId, track]);

  const synchronize = async () => {
    if (!shown?.plain || pending) return;
    setSync({ status: 'queued', available: true });
    try {
      const { data } = await apiService.lyricaSync({
        ...query(),
        plain: shown.plain,
        text_token: shown.text_token,
        manual: true,
      });
      if (!alive.current) return;
      if (data.status === 'done' && data.synced?.length) {
        setTimed({ id: shown.id, lines: data.synced, name: data.name || 'Lyrica' });
        setSync({ status: 'idle', available: true });
      } else {
        setSync({ ...progressOf(data), available: data.available !== false });
      }
    } catch (e) {
      if (!alive.current) return;
      setSync({
        status: 'error',
        error: errorText(e, 'Не удалось запустить синхронизацию'),
        available: true,
      });
    }
  };

  const pick = (text: LyricsSource) => {
    setPickedId(text.id);
    if (!texts.some((known) => known.id === text.id)) setPicked((prev) => [...prev, text]);
    // Without a signature the text came from nowhere the server knows, and it is not stored.
    if (!text.choice_token || text.mine) return;
    const { source, source_key, plain, synced, duration, choice_token } = text;
    apiService
      .chooseLyrics({
        title: track.title,
        artist: track.artist,
        choice: { source, source_key, plain, synced, duration, choice_token },
      })
      .then(({ data }) => alive.current && setChoices(data.texts ?? []))
      .catch(() => {});
  };

  const search = async (raw: string) => {
    const id = ++searchId.current;
    const text = raw.trim();
    if (text.length < 2) {
      setFound(null);
      return;
    }
    setFound({ query: text, loading: true, error: null, items: [] });
    try {
      const { data } = await apiService.lyricsSearch(text, query().duration);
      if (!alive.current || id !== searchId.current) return;
      const items = mergeTexts((data.results ?? []).map((item, i) => ({ ...item, id: `found:${id}:${item.id ?? i}` })));
      setFound({ query: text, loading: false, error: null, items });
    } catch (e) {
      if (!alive.current || id !== searchId.current) return;
      setFound({ query: text, loading: false, error: errorText(e, 'Поиск не удался'), items: [] });
    }
  };

  const clearSearch = () => {
    searchId.current += 1;
    setFound(null);
  };

  return {
    loading: loading && !shown,
    sourcesLoading,
    instrumental: !shown && Boolean(primary?.instrumental),
    texts,
    shown,
    lines,
    sourceName: shown && timed?.id === shown.id && !shown.synced?.length ? timed.name : shown?.source,
    pick,
    found,
    search,
    clearSearch,
    sync: {
      ...sync,
      pending,
      /** Timings can be made for the text on screen. */
      offered: sync.available && hasText(shown) && !lines,
      start: synchronize,
    },
  };
}

export type Lyrics = ReturnType<typeof useLyrics>;

const progressOf = (data: LyricaSyncResponse): Pick<Sync, 'status' | 'progress' | 'error'> => {
  if (data.status === 'queued' || data.status === 'processing') {
    return { status: data.status, progress: data.progress };
  }
  if (data.status === 'error') {
    return { status: 'error', error: data.error || 'Не удалось синхронизировать текст' };
  }
  return { status: 'idle' };
};
