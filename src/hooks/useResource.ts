import { useCallback, useEffect, useRef, useState } from 'react';
import type { DependencyList } from 'react';

interface ResourceState<T> {
  data: T | null;
  loading: boolean;
  error: string | null;
}

interface ResourceResult<T> extends ResourceState<T> {
  reload: () => Promise<void>;
  setData: (updater: T | null | ((prev: T | null) => T | null)) => void;
}

/**
 * One place for "fetch on mount, then show loading / error / empty".
 *
 * Two things this gets right that hand-written effects usually do not:
 *
 * 1. `loading` starts as `true` in the initial state, so the mount path never
 *    needs a synchronous setState. That is what keeps it off
 *    react-hooks/set-state-in-effect, which flags a setState reachable from the
 *    effect body because it cascades a render.
 * 2. Every request is tagged with a run id and stale responses are dropped, so
 *    a slow first response cannot overwrite a newer reload. Bumping the id at
 *    the start of each effect run is also what makes a dep change invalidate
 *    the previous in-flight request, so no cleanup is needed for that.
 */
export function useResource<T>(
  fetcher: () => Promise<T>,
  deps: DependencyList,
  options?: { initialData?: T | null; errorMessage?: string },
): ResourceResult<T> {
  const fetcherRef = useRef(fetcher);
  const runId = useRef(0);
  const errorRef = useRef(options?.errorMessage);
  const [state, setState] = useState<ResourceState<T>>({
    data: options?.initialData ?? null,
    loading: true,
    error: null,
  });

  // Declared before the loading effect so the ref is fresh when it runs.
  useEffect(() => {
    fetcherRef.current = fetcher;
    errorRef.current = options?.errorMessage;
  });

  const fetchInto = useCallback(async () => {
    const id = ++runId.current;
    try {
      // First await comes before any setState on purpose (see note above).
      const data = await fetcherRef.current();
      if (id !== runId.current) return;
      setState({ data, loading: false, error: null });
    } catch {
      if (id !== runId.current) return;
      setState((prev) => ({
        ...prev,
        loading: false,
        error: errorRef.current ?? 'Не удалось загрузить данные',
      }));
    }
  }, []);

  useEffect(() => {
    void fetchInto();
    // `deps` is supplied by the caller and is constant in length per call site.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fetchInto, ...deps]);

  const reload = useCallback(() => {
    // Called from event handlers (retry, pull-to-refresh), never from an
    // effect body. Only fall back to a full-screen spinner when there is
    // nothing on screen yet: blanking a loaded list on pull-to-refresh is
    // worse than showing slightly stale rows.
    setState((prev) => ({ ...prev, loading: prev.data === null, error: null }));
    return fetchInto();
  }, [fetchInto]);

  const setData = useCallback<ResourceResult<T>['setData']>((updater) => {
    // A local mutation (new comment, like, rename) wins over a request that
    // started before it: invalidate that request and stop its spinner.
    runId.current += 1;
    setState((prev) => ({
      ...prev,
      loading: false,
      data:
        typeof updater === 'function'
          ? (updater as (p: T | null) => T | null)(prev.data)
          : updater,
    }));
  }, []);

  return { ...state, reload, setData };
}