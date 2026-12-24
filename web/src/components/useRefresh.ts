import { useState } from 'react';

/** Marks the time while `reload` of `useLoad` works, it never rejects. */
export function useRefresh(reload: () => Promise<void>) {
  const [isBusy, setIsBusy] = useState(false);
  const refresh = async () => {
    setIsBusy(true);
    await reload();
    setIsBusy(false);
  };
  return { isBusy, refresh };
}
