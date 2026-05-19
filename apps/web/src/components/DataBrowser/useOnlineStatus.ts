'use client';

import { useEffect, useState } from 'react';

export function useOnlineStatus(): boolean {
  // Start `true` so SSR and the first client render agree (the server has no
  // `navigator`). The real value is read in the effect, post-hydration.
  const [isOnline, setIsOnline] = useState(true);

  useEffect(() => {
    setIsOnline(navigator.onLine);
    const on = () => setIsOnline(true);
    const off = () => setIsOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);

  return isOnline;
}
