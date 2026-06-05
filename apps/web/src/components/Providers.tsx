'use client';

import { SerwistProvider } from '@serwist/next/react';
import type { AbstractIntlMessages } from 'next-intl';
import { NextIntlClientProvider } from 'next-intl';
import { PrimeReactProvider } from 'primereact/api';
import { AICapabilityProvider } from '@/context/AICapabilityContext';
import { ToastProvider } from '@/context/ToastContext';
import { CommandPalette } from './CommandPalette';
import { PwaInstallPrompt } from './PwaInstallPrompt';
import { PwaModeBanner } from './PwaModeBanner';
import { QueryProvider } from './QueryProvider';
import { UpdateRequiredModal } from './UpdateRequiredModal';
import { UpdateToast } from './UpdateToast';

interface ProvidersProps {
  children: React.ReactNode;
  locale: string;
  messages: AbstractIntlMessages;
  timeZone: string;
}

export function Providers({ children, locale, messages, timeZone }: ProvidersProps) {
  return (
    <NextIntlClientProvider locale={locale} messages={messages} timeZone={timeZone}>
      {/* SerwistProvider registers /sw.js and exposes the SW update lifecycle to
          <UpdateToast /> via useSerwist(). It registers in every environment;
          the SW build itself is gated by ENABLE_SW in next.config.ts. */}
      <SerwistProvider swUrl="/sw.js">
        <QueryProvider>
          <PrimeReactProvider>
            <ToastProvider>
              <AICapabilityProvider>
                {children}
                <CommandPalette />
                <UpdateToast />
                <UpdateRequiredModal />
                <PwaInstallPrompt />
                <PwaModeBanner />
              </AICapabilityProvider>
            </ToastProvider>
          </PrimeReactProvider>
        </QueryProvider>
      </SerwistProvider>
    </NextIntlClientProvider>
  );
}
