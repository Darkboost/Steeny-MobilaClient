import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { apiService } from '@/services/endpoints';
import { useAuthStore } from '@/store/authStore';
import { usePlayerStore } from '@/store/playerStore';
import type {
  LyricaSyncResponse, LyricsResponse, LyricsSource, Nullable, PlayableTrack, SingerDocument,
} from '@/types';
import { errorText } from '@/utils/errors';
import {
  AUTO_ID, hasText, LYRICA_MODEL, LYRICA_NAME, lyricsModel, lyricsModelName, lyricsQuery,
  mergeTexts, resultModel, type SyncedLine,
} from '@/utils/lyrics';
import { normalizeSinger } from '@/utils/singer';

const POLL_MS = 4000;

interface Sync {
  status: 'idle' | 'queued' | 'processing' | 'error';
  progress?: number;
  error?: string;
  /** `false` once the server says its synchronizer is off. */
  available: boolean;
  singer?: Nullable<SingerDocument>;
  singerAvailable?: boolean;
  singerLocked?: boolean;
}

interface Found {
  query: string;
  loading: boolean;
  error: string | null;
  items: LyricsSource[];
}

interface Timed {
  id: LyricsSource['id'];
  lines: SyncedLine[];
  name: string;
  /** The synchronizer version that made these lines. */
  model: string;
  singer?: Nullable<SingerDocument>;
}

const singerFlags = (data: LyricaSyncResponse): Pick<Sync, 'singer' | 'singerAvailable' | 'singerLocked'> => ({
  singer: data.singer,
  singerAvailable: data.singer_available,
  singerLocked: data.singer_locked,
});

/** Lyrica results are kept per text id, so another source can still show its own timing. */
const rememberTimed = (list: Timed[], id: LyricsSource['id'], data: LyricaSyncResponse): Timed[] => {
  if (!data.synced?.length) return list;
  const model = resultModel(data.result_model);
  const result: Timed = {
    id,
    lines: data.synced,
    name: data.result_name || data.name || lyricsModelName(model) || LYRICA_NAME,
    model,
    singer: data.singer,
  };
  return [...list.filter((item) => item.id !== id), result];
};

/**
 * Every text of one track: the server's best match, the other services, what
 * listeners chose and what was found by hand. Lives as long as the track does,
 * so mount it with the track's key.
 */
export function useLyrics(track: PlayableTrack, active: boolean) {
  const requested = useRef(false);
  const requestedPlus = useRef(false);
  const isPlus = useAuthStore((s) => Boolean(s.user?.is_plus));
  const [primary, setPrimary] = useState<LyricsResponse | null>(null);
  const [loading, setLoading] = useState(true);
  const [sources, setSources] = useState<LyricsSource[]>([]);
  const [sourcesLoading, setSourcesLoading] = useState(true);
  const [choices, setChoices] = useState<LyricsSource[]>([]);
  const [picked, setPicked] = useState<LyricsSource[]>([]);
  const [pickedId, setPickedId] = useState<LyricsSource['id'] | null>(null);
  const [found, setFound] = useState<Found | null>(null);
  /** Timings (and Singer words) that Lyrica made for the texts. */
  const [timed, setTimed] = useState<Timed[]>([]);
  const [sync, setSync] = useState<Sync>({ status: 'idle', available: true });
  /** The text the current Lyrica job was started for. */
  const [syncTargetId, setSyncTargetId] = useState<LyricsSource['id'] | null>(null);
  const syncBusy = useRef(false);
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
    // A fresh Plus activation means the server now sends the words it hid
    // before, so the lyrics must be fetched again once.
    if (!active || (requested.current && requestedPlus.current === isPlus)) return;
    if (requested.current && !isPlus) {
      // Plus may have ended: drop the old words while the locked payload loads.
      setPrimary((prev) => (prev?.singer ? { ...prev, singer: null, singer_locked: true } : prev));
      setTimed((prev) => prev.map((item) => (item.singer ? { ...item, singer: undefined } : item)));
    }
    requested.current = true;
    requestedPlus.current = isPlus;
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
        if (alive.current) {
          setSync({ ...progressOf(data), available: data.available !== false, ...singerFlags(data) });
        }
      })
      .catch(() => {});
  }, [active, track, isPlus]);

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

  // A finished Lyrica job replaces the timings of the text it was made for.
  const shownTimed = shown ? timed.find((item) => item.id === shown.id) : undefined;
  const lines: SyncedLine[] | null = shownTimed
    ? shownTimed.lines
    : shown?.synced?.length
      ? shown.synced
      : null;

  const pending = sync.status === 'queued' || sync.status === 'processing';
  // A job resumed from the server has no local target yet; the shown text stands in for it.
  const activeTargetId = syncTargetId ?? shown?.id ?? null;

  /** Keep a finished Lyrica result (and, for the track's own text, refresh its metadata). */
  const rememberResult = useCallback((targetId: LyricsSource['id'], data: LyricaSyncResponse) => {
    setTimed((prev) => rememberTimed(prev, targetId, data));
    const synced = data.synced;
    if (targetId !== AUTO_ID || !synced?.length) return;
    const model = resultModel(data.result_model);
    setPrimary((prev) =>
      prev
        ? {
            ...prev,
            synced,
            source: data.result_name || data.name || lyricsModelName(model) || LYRICA_NAME,
            ai_synced: true,
            ai_model: model,
            ...(typeof data.match_ratio === 'number' ? { match_ratio: data.match_ratio } : {}),
          }
        : prev,
    );
  }, []);

  // The server drops a job nobody asks about, so it is asked until it is done.
  useEffect(() => {
    if (!pending) return;
    let timer: ReturnType<typeof setTimeout>;
    const params = lyricsQuery(track, usePlayerStore.getState().duration);
    const ask = async () => {
      try {
        const { data } = await apiService.lyricaStatus(params);
        if (!alive.current) return;
        const available = data.available !== false;
        if (data.status === 'done' && data.synced?.length) {
          if (activeTargetId !== null) rememberResult(activeTargetId, data);
          setSync({ status: 'idle', available: true, ...singerFlags(data) });
          setSyncTargetId(null);
          syncBusy.current = false;
          return;
        }
        if (data.status === 'queued' || data.status === 'processing') {
          setSync({ ...progressOf(data), available, ...singerFlags(data) });
          timer = setTimeout(ask, POLL_MS);
          return;
        }
        if (data.status === 'idle' && data.note) {
          setSync({
            status: 'error',
            error: data.note,
            available,
            ...singerFlags(data),
          });
          syncBusy.current = false;
          return;
        }
        setSync({ ...progressOf(data), available, ...singerFlags(data) });
        setSyncTargetId(null);
        syncBusy.current = false;
      } catch {
        /* a lost answer is not a failed job */
        timer = setTimeout(ask, POLL_MS);
      }
    };
    timer = setTimeout(ask, POLL_MS);
    return () => clearTimeout(timer);
  }, [pending, activeTargetId, track, rememberResult]);

  /** Which synchronizer is responsible for a text's timings, including a fresh local result. */
  const modelOf = (text: LyricsSource | null | undefined): string | null => {
    if (!text) return null;
    const local = timed.find((item) => item.id === text.id);
    return local?.model ?? lyricsModel(text);
  };
  const isOutdated = (text: LyricsSource | null | undefined): boolean => {
    const model = modelOf(text);
    return model !== null && model !== LYRICA_MODEL;
  };
  const isRegenerable = (text: LyricsSource | null | undefined): boolean =>
    modelOf(text) === LYRICA_MODEL;
  const canSynchronize = (text: LyricsSource | null | undefined): boolean => {
    if (!text || !sync.available) return false;
    // Lyrica-made timings can always be redone: an old version's move to v1.1,
    // the current one's regenerate.
    if (modelOf(text)) return true;
    if (text.synced?.length || timed.some((item) => item.id === text.id)) return false;
    return hasText(text);
  };

  const synchronize = async (target: LyricsSource | null | undefined) => {
    if (!target || !canSynchronize(target)) return;
    if (syncBusy.current || pending) return;
    const targetId = target.id;
    const model = modelOf(target);
    // The server times a text it signed (`text_token`). An old result can lack
    // its plain words; another known text is sent as the fallback the server
    // itself falls back to, and its own cache still provides the words.
    const ownPlain = target.plain?.trim() ? target.plain : '';
    const fallbackPlain = model && !ownPlain
      ? texts.find((text) => text.plain?.trim())?.plain ?? ''
      : '';
    const plain = ownPlain || fallbackPlain;
    const textToken = ownPlain ? target.text_token : undefined;
    syncBusy.current = true;
    setSyncTargetId(targetId);
    setSync({ status: 'queued', available: true });
    try {
      const { data } = await apiService.lyricaSync({
        ...query(),
        ...(plain ? { plain } : {}),
        ...(plain && textToken ? { text_token: textToken } : {}),
        manual: true,
        // A finished job for this track belongs to the text it was made for;
        // `regenerate` redoes it for this text — a legacy result moves to v1.1.
        regenerate: true,
      });
      if (!alive.current) return;
      if (data.status === 'done' && data.synced?.length) {
        rememberResult(targetId, data);
        setSyncTargetId(null);
        setSync({ status: 'idle', available: true, ...singerFlags(data) });
        syncBusy.current = false;
        return;
      }
      const available = data.available !== false;
      const outcome = progressOf(data);
      setSync({ ...outcome, available, ...singerFlags(data) });
      if (outcome.status === 'queued' || outcome.status === 'processing') return;
      if (outcome.status === 'idle') setSyncTargetId(null);
      syncBusy.current = false;
    } catch (e) {
      if (!alive.current) return;
      setSync({
        status: 'error',
        error: errorText(e, 'Не удалось запустить синхронизацию'),
        available: true,
      });
      syncBusy.current = false;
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

  // The server sends `singer` only to Plus (or when billing is not open yet).
  // Active Plus is also watched above so ending it drops any cached words.
  const rawSinger = shownTimed ? shownTimed.singer : shown?.singer;
  const singer = useMemo(() => normalizeSinger(rawSinger), [rawSinger]);
  const singerAvailable = Boolean(primary?.singer_available || sync.singerAvailable || singer);
  const singerLocked = !singer && Boolean(primary?.singer_locked || sync.singerLocked);
  const isSynced = (text: LyricsSource | null | undefined): boolean =>
    Boolean(text && (text.synced?.length || timed.some((item) => item.id === text.id)));

  return {
    loading: loading && !shown,
    sourcesLoading,
    instrumental: !shown && Boolean(primary?.instrumental),
    texts,
    shown,
    lines,
    sourceName: shown && shownTimed ? shownTimed.name : shown?.source,
    /** Lyrica Singer v1 word timings, available only with Steeny Plus. */
    singer,
    singerName: sync.singerAvailable || primary?.singer_available ? 'Lyrica Singer v1' : null,
    singerAvailable,
    singerLocked,
    pick,
    found,
    search,
    clearSearch,
    sync: {
      ...sync,
      pending,
      targetId: syncTargetId,
      /** Timings can be made (or remade) for the text on screen. */
      offered: canSynchronize(shown),
      start: () => synchronize(shown),
      startText: (text: LyricsSource) => synchronize(text),
      isSynced,
      canSync: canSynchronize,
      isOutdated,
      isRegenerable,
      modelName: (text: LyricsSource | null | undefined) => lyricsModelName(modelOf(text)),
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
