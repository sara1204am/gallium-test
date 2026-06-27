'use client';

// Single source of "is a newer version deployed?" truth for the UI.
//
// Compares the version baked into THIS bundle (`BUNDLE_VERSION`) against the
// version the SERVER currently reports (`/api/version` via `getServerVersion`).
// Re-checks on mount, on window focus, and — when `opts.poll` is set — on a
// 5-minute interval, so a long-lived tab notices a deploy and can prompt a
// reload. All fetches share one AbortController and are aborted on unmount.
import { useEffect, useRef, useState } from 'react';
import { BUNDLE_VERSION, getServerVersion } from '@/lib/api/version';

export interface VersionStatus {
  bundleVersion: string;
  serverVersion: string | null;
  updateAvailable: boolean;
}

const POLL_INTERVAL_MS = 5 * 60 * 1000;

export function useVersionStatus(opts?: { poll?: boolean }): VersionStatus {
  const poll = opts?.poll ?? false;
  const [serverVersion, setServerVersion] = useState<string | null>(null);

  // Tracks the in-flight fetch so a new check aborts the previous one, and so
  // unmount aborts whatever is pending.
  const controllerRef = useRef<AbortController | null>(null);

  useEffect(() => {
    let mounted = true;

    const check = async () => {
      // Abort any still-pending fetch before starting a fresh one.
      controllerRef.current?.abort();
      const controller = new AbortController();
      controllerRef.current = controller;
      const version = await getServerVersion(controller.signal);
      if (!mounted) return;
      setServerVersion(version);
    };

    void check();

    const onFocus = () => {
      void check();
    };
    window.addEventListener('focus', onFocus);

    const intervalId = poll ? window.setInterval(() => void check(), POLL_INTERVAL_MS) : null;

    return () => {
      mounted = false;
      window.removeEventListener('focus', onFocus);
      if (intervalId !== null) window.clearInterval(intervalId);
      controllerRef.current?.abort();
    };
  }, [poll]);

  return {
    bundleVersion: BUNDLE_VERSION,
    serverVersion,
    updateAvailable: serverVersion != null && serverVersion !== BUNDLE_VERSION,
  };
}
