'use client';

import { SerwistProvider } from '@serwist/next/react';
import type { AbstractIntlMessages } from 'next-intl';
import { NextIntlClientProvider } from 'next-intl';
import { PrimeReactProvider } from 'primereact/api';
import { AICapabilityProvider } from '@/context/AICapabilityContext';
import { ToastProvider } from '@/context/ToastContext';
import { CatalogCacheSync } from './CatalogCacheSync';
import { CommandPalette } from './CommandPalette';
import { ConfirmActionProvider } from './ConfirmActionDialog';
import { PwaInstallPrompt } from './PwaInstallPrompt';
import { PwaModeBanner } from './PwaModeBanner';
import { QueryProvider } from './QueryProvider';
import { StaleSyncGuard } from './StaleSyncGuard';
import { UpdateRequiredModal } from './UpdateRequiredModal';
import { UpdateToast } from './UpdateToast';

interface ProvidersProps {
  children: React.ReactNode;
  locale: string;
  messages: AbstractIntlMessages;
  timeZone: string;
  /** Whether to register the service worker (ENABLE_SW !== '0'). Defaults true.
   *  When false, no SW is registered AND the SW-update UI is omitted — used by
   *  the ENABLE_SW=0 kill switch and to avoid stale-chunk caching in dev. */
  enableSw?: boolean;
}

export function Providers({ children, locale, messages, timeZone, enableSw = true }: ProvidersProps) {
  const inner = (
    <QueryProvider>
      <PrimeReactProvider>
        <ToastProvider>
          <ConfirmActionProvider>
            <AICapabilityProvider>
              {children}
              <CommandPalette />
              {/* Forces a full re-sync when the server flags the cached data as
                  too old; blocks on unsaved changes. Independent of the SW. */}
              <StaleSyncGuard />
              {/* Invalidates the persisted catalog cache on the `catalog:changed`
                  WS broadcast (and on reconnect). Headless. */}
              <CatalogCacheSync />
              {/* UpdateToast/UpdateRequiredModal call useSerwist() — only mount them
                  when the SerwistProvider is present (enableSw). */}
              {enableSw && <UpdateToast />}
              {enableSw && <UpdateRequiredModal />}
              <PwaInstallPrompt />
              <PwaModeBanner />
            </AICapabilityProvider>
          </ConfirmActionProvider>
        </ToastProvider>
      </PrimeReactProvider>
    </QueryProvider>
  );
  return (
    <NextIntlClientProvider locale={locale} messages={messages} timeZone={timeZone}>
      {/* SerwistProvider registers /sw.js and exposes the SW update lifecycle to
          <UpdateToast /> via useSerwist(). Gated by ENABLE_SW so the kill switch
          (and dev opt-out) fully disables the SW — registration included, not
          just the build. */}
      {enableSw ? <SerwistProvider swUrl="/sw.js">{inner}</SerwistProvider> : inner}
    </NextIntlClientProvider>
  );
}
