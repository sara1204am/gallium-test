'use client';

import { useCallback, useEffect, useRef, useState } from 'react';

export interface GraceState {
  active: boolean;
  secs: number;
  paused: boolean;
  start: (onComplete: () => void) => void;
  cancel: () => void;
  resume: () => void;
}

/**
 * 5-second cancellable grace period before a destructive job is enqueued
 * (spec §2.8 / §5.7). Pauses automatically when the tab is hidden; the caller's
 * `onComplete` runs only if the countdown reaches 0 without cancellation.
 */
export function useGrace(seconds = 5): GraceState {
  const [active, setActive] = useState(false);
  const [secs, setSecs] = useState(seconds);
  const [paused, setPaused] = useState(false);
  const cbRef = useRef<(() => void) | null>(null);

  const start = useCallback(
    (onComplete: () => void) => {
      cbRef.current = onComplete;
      setSecs(seconds);
      setPaused(false);
      setActive(true);
    },
    [seconds],
  );

  const cancel = useCallback(() => {
    setActive(false);
    cbRef.current = null;
  }, []);

  const resume = useCallback(() => setPaused(false), []);

  useEffect(() => {
    if (!active) return;
    const onVis = () => {
      if (document.hidden) setPaused(true);
    };
    document.addEventListener('visibilitychange', onVis);
    return () => document.removeEventListener('visibilitychange', onVis);
  }, [active]);

  useEffect(() => {
    if (!active || paused) return;
    if (secs <= 0) {
      const cb = cbRef.current;
      setActive(false);
      cbRef.current = null;
      cb?.();
      return;
    }
    const t = setTimeout(() => setSecs((s) => s - 1), 1000);
    return () => clearTimeout(t);
  }, [active, paused, secs]);

  return { active, secs, paused, start, cancel, resume };
}
