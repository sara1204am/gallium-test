'use client';

import { useEffect, useState } from 'react';

/**
 * Tracks the browser's online/offline status. Starts optimistic (`true`) on the
 * server and during the first paint, then syncs to `navigator.onLine` and the
 * `online`/`offline` window events. Used to disable mutation controls while
 * offline (settings forms are online-only).
 */
export function useOnline(): boolean {
  const [online, setOnline] = useState(true);

  useEffect(() => {
    setOnline(navigator.onLine);
    const on = () => setOnline(true);
    const off = () => setOnline(false);
    window.addEventListener('online', on);
    window.addEventListener('offline', off);
    return () => {
      window.removeEventListener('online', on);
      window.removeEventListener('offline', off);
    };
  }, []);

  return online;
}
