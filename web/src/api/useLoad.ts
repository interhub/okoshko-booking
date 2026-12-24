import { useCallback, useEffect, useState } from 'react';
import { ApiError, api, messageOf } from './client.ts';

interface Loaded<T> {
  path: string;
  data: T | null;
  error: string | null;
  isMissing: boolean;
}

async function load<T>(path: string): Promise<Loaded<T>> {
  try {
    return { path, data: await api.get<T>(path), error: null, isMissing: false };
  } catch (error) {
    const isMissing = error instanceof ApiError && error.code === 'not_found';
    return { path, data: null, error: messageOf(error), isMissing };
  }
}

/** Loads a path and keeps the previous data on screen while `reload` works. */
export function useLoad<T>(path: string) {
  const [loaded, setLoaded] = useState<Loaded<T> | null>(null);
  const reload = useCallback(async () => setLoaded(await load<T>(path)), [path]);

  useEffect(() => {
    let isActual = true;
    void load<T>(path).then((result) => {
      if (isActual) setLoaded(result);
    });
    return () => {
      isActual = false;
    };
  }, [path]);

  const current = loaded?.path === path ? loaded : null;
  return { data: current?.data ?? null, error: current?.error ?? null, isMissing: current?.isMissing ?? false, reload };
}
