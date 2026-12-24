import { createContext, type ReactNode, useCallback, useContext, useEffect, useMemo, useState } from 'react';
import type { Me } from '../../../shared/contract.ts';
import { api } from './client.ts';

interface Session {
  /** Null until the first answer of the server. */
  me: Me | null;
  setMe: (me: Me) => void;
  refresh: () => Promise<void>;
  signOut: () => Promise<void>;
}

const RETRY_MS = 3000;
const SessionContext = createContext<Session | null>(null);

export function SessionProvider({ children }: { children: ReactNode }) {
  const [me, setMe] = useState<Me | null>(null);

  // A failed request says nothing about who this is, so the last known person stays.
  const refresh = useCallback(() => api.get<Me>('/me').then(setMe, () => undefined), []);
  const signOut = useCallback(async () => {
    await api.post('/auth/logout');
    // A full load drops everything that belonged to this person.
    window.location.assign('/');
  }, []);
  const session = useMemo<Session>(() => ({ me, setMe, refresh, signOut }), [me, refresh, signOut]);

  useEffect(() => {
    let timer: ReturnType<typeof setTimeout> | undefined;
    let isAsking = false;
    const ask = async () => {
      if (isAsking) return;
      isAsking = true;
      clearTimeout(timer);
      try {
        setMe(await api.get<Me>('/me'));
      } catch {
        // A failure says nothing about who this is, so the person must not look signed out.
        timer = setTimeout(ask, RETRY_MS);
      }
      isAsking = false;
    };
    // Another tab may have signed somebody else in.
    const askWhenSeen = () => {
      if (document.visibilityState === 'visible') void ask();
    };
    void ask();
    document.addEventListener('visibilitychange', askWhenSeen);
    return () => {
      clearTimeout(timer);
      document.removeEventListener('visibilitychange', askWhenSeen);
    };
  }, []);

  return <SessionContext value={session}>{children}</SessionContext>;
}

export function useSession(): Session {
  const session = useContext(SessionContext);
  if (!session) throw new Error('useSession needs SessionProvider above it');
  return session;
}
