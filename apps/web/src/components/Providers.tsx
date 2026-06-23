'use client';

import { SerwistProvider } from '@serwist/turbopack/react';
import type { AbstractIntlMessages } from 'next-intl';
import { NextIntlClientProvider } from 'next-intl';
import { PrimeReactProvider } from 'primereact/api';
import { AICapabilityProvider } from '@/context/AICapabilityContext';
import { ToastProvider } from '@/context/ToastContext';
import { UxSettingsProvider } from '@/context/UxSettingsContext';
import { setDateTimeConfig, type DateFormat, type TimeFormat } from '@/lib/format/datetime-config';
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
  /** UX runtime settings injected at the root (apply-on-reload, D4). */
  uxFontFamily?: string;
  uxEnableTransitions?: boolean;
  uxDisableExternalAvatars?: boolean;
  pageSizeDefault?: number;
  pageSizeMax?: number;
  catalogMaxAgeMs?: number;
  locDateFormat?: string;
  locTimeFormat?: string;
  locTimezone?: string;
}

// Kept in sync with FONT_FAMILIES (server constants); inlined to respect the
// server/client import boundary.
const FONT_CSS: Record<string, string> = {
  system: 'system-ui, -apple-system, sans-serif',
  inter: '"Inter", sans-serif',
  lato: '"Lato", sans-serif',
  roboto: '"Roboto", sans-serif',
  poppins: '"Poppins", sans-serif',
  noto: '"Noto Sans", sans-serif',
};

export function Providers({
  children,
  locale,
  messages,
  timeZone,
  enableSw = true,
  uxFontFamily = 'system',
  uxEnableTransitions = true,
  uxDisableExternalAvatars = false,
  pageSizeDefault = 25,
  pageSizeMax = 100,
  catalogMaxAgeMs = 604_800_000,
  locDateFormat = 'long',
  locTimeFormat = '24h',
  locTimezone = 'UTC',
}: ProvidersProps) {
  // Date/time format config (D4): set synchronously here so SSR and the first
  // client render — both run this body with the same injected value — agree, and
  // `lib/format/datetime` produces byte-identical output (no hydration mismatch).
  setDateTimeConfig({
    dateFormat: locDateFormat as DateFormat,
    timeFormat: locTimeFormat as TimeFormat,
    timeZone: locTimezone,
  });
  // Apply-on-reload (D4): font + transitions are pure CSS (no flash, SSR-rendered);
  // avatar + page-size flow through UxSettingsContext. The 'system' font keeps the
  // app's current default (no override).
  const cssOverrides = [
    uxFontFamily !== 'system' && FONT_CSS[uxFontFamily]
      ? `:root{--font-sans:${FONT_CSS[uxFontFamily]};}`
      : '',
    uxEnableTransitions
      ? ''
      : '*,*::before,*::after{transition:none!important;animation:none!important;}',
  ].join('');
  const inner = (
    <UxSettingsProvider
      value={{ disableExternalAvatars: uxDisableExternalAvatars, pageSizeDefault, pageSizeMax }}
    >
      {/* biome-ignore lint/security/noDangerouslySetInnerHtml: built from a fixed font map + booleans, no user input */}
      {cssOverrides ? <style dangerouslySetInnerHTML={{ __html: cssOverrides }} /> : null}
      <QueryProvider catalogMaxAgeMs={catalogMaxAgeMs}>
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
    </UxSettingsProvider>
  );
  return (
    <NextIntlClientProvider locale={locale} messages={messages} timeZone={timeZone}>
      {/* SerwistProvider registers the worker served by the @serwist/turbopack
          Route Handler at /serwist/sw.js and exposes the SW update lifecycle to
          <UpdateToast /> via useSerwist(). The handler emits
          `Service-Worker-Allowed: /`, so `scope: '/'` lets the worker control
          the whole origin despite being served from a sub-path. Gated by
          ENABLE_SW so the kill switch (and dev opt-out) fully disables the SW —
          registration included, not just the build. */}
      {enableSw ? (
        <SerwistProvider swUrl="/serwist/sw.js" options={{ scope: '/' }}>
          {inner}
        </SerwistProvider>
      ) : (
        inner
      )}
    </NextIntlClientProvider>
  );
}
