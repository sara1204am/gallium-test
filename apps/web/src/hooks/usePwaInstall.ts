'use client';

// PWA-004 — install-prompt state for the in-app install UI.
//
// Captures the Chrome/Edge/Android `beforeinstallprompt` event so the app can
// offer its own install button at a chosen moment, and detects iOS Safari
// (which has no such event) so we can show "Add to Home Screen" instructions
// instead. Returns nothing actionable once the app is already installed or
// running standalone.
import { useCallback, useEffect, useState } from 'react';

// The `beforeinstallprompt` event is not in the DOM lib's typings yet.
interface BeforeInstallPromptEvent extends Event {
  prompt(): Promise<void>;
  readonly userChoice: Promise<{ outcome: 'accepted' | 'dismissed'; platform: string }>;
}

export interface PwaInstallState {
  /** True when a native install prompt has been captured and can be shown. */
  canInstall: boolean;
  /** True on iOS Safari (no native prompt) when not already standalone. */
  iosVisible: boolean;
  /** True once the app has been installed during this session. */
  installed: boolean;
  /** Trigger the captured native prompt. No-op if `canInstall` is false. */
  install: () => Promise<void>;
}

function isStandalone(): boolean {
  if (typeof window === 'undefined') return false;
  // iOS Safari exposes `navigator.standalone`; everyone else uses the media query.
  const iosStandalone = (navigator as Navigator & { standalone?: boolean }).standalone === true;
  return window.matchMedia('(display-mode: standalone)').matches || iosStandalone;
}

export function usePwaInstall(): PwaInstallState {
  const [promptEvent, setPromptEvent] = useState<BeforeInstallPromptEvent | null>(null);
  const [installed, setInstalled] = useState(false);
  const [iosVisible, setIosVisible] = useState(false);

  useEffect(() => {
    const onBeforeInstall = (event: Event) => {
      // Prevent the mini-infobar so we can present our own UI on our schedule.
      event.preventDefault();
      setPromptEvent(event as BeforeInstallPromptEvent);
    };
    const onAppInstalled = () => {
      setInstalled(true);
      setPromptEvent(null);
    };

    window.addEventListener('beforeinstallprompt', onBeforeInstall);
    window.addEventListener('appinstalled', onAppInstalled);

    const isIos = /iphone|ipad|ipod/i.test(navigator.userAgent);
    if (isIos && !isStandalone()) {
      setIosVisible(true);
    }

    return () => {
      window.removeEventListener('beforeinstallprompt', onBeforeInstall);
      window.removeEventListener('appinstalled', onAppInstalled);
    };
  }, []);

  const install = useCallback(async () => {
    if (!promptEvent) return;
    await promptEvent.prompt();
    const { outcome } = await promptEvent.userChoice;
    if (outcome === 'accepted') setInstalled(true);
    // The event can only be used once; drop it either way.
    setPromptEvent(null);
  }, [promptEvent]);

  return {
    canInstall: promptEvent !== null && !installed,
    iosVisible: iosVisible && !installed,
    installed,
    install,
  };
}
