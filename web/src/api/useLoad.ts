import { useCallback, useEffect, useState } from 'react';
import { ApiError, api, messageOf } from './client.ts';
import { useSession } from './session.tsx';

interface Loaded<T> {
  path: string;
  data: T | null;
  error: string | null;
  isMissing: boolean;
  isSignedOut: boolean;
}

async function load<T>(path: string): Promise<Loaded<T>> {
  try {
    return { path, data: await api.get<T>(path), error: null, isMissing: false, isSignedOut: false };
  } catch (error) {
    const code = error instanceof ApiError ? error.code : null;
    return { path, data: null, error: messageOf(error), isMissing: code === 'not_found', isSignedOut: code === 'unauthorized' };
  }
}

/** A failed reload of the same path keeps what is on the screen, unless the page or the session is gone. */
function keepData<T>(previous: Loaded<T> | null, next: Loaded<T>): Loaded<T> {
  const isKept = next.error !== null && !next.isMissing && !next.isSignedOut && previous?.path === next.path;
  return isKept ? { ...next, data: previous.data } : next;
}

/** Loads a path and keeps the previous data on screen while `reload` works. A lost session leads the page to the sign-in. */
export function useLoad<T>(path: string) {
  const { refresh } = useSession();
  const [loaded, setLoaded] = useState<Loaded<T> | null>(null);
  const reload = useCallback(async () => {
    const result = await load<T>(path);
    setLoaded((previous) => keepData(previous, result));
  }, [path]);

  useEffect(() => {
    let isActual = true;
    void load<T>(path).then((result) => {
      if (isActual) setLoaded(result);
    });
    return () => {
      isActual = false;
    };
  }, [path]);

  const isSignedOut = loaded?.isSignedOut ?? false;
  useEffect(() => {
    if (isSignedOut) void refresh();
  }, [isSignedOut, refresh]);

  const current = loaded?.path === path ? loaded : null;
  return { data: current?.data ?? null, error: current?.error ?? null, isMissing: current?.isMissing ?? false, reload };
}
