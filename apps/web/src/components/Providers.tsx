'use client';

import type { AbstractIntlMessages } from 'next-intl';
import { NextIntlClientProvider } from 'next-intl';
import { PrimeReactProvider } from 'primereact/api';
import { AICapabilityProvider } from '@/context/AICapabilityContext';
import { ToastProvider } from '@/context/ToastContext';
import { CommandPalette } from './CommandPalette';
import { QueryProvider } from './QueryProvider';

interface ProvidersProps {
  children: React.ReactNode;
  locale: string;
  messages: AbstractIntlMessages;
  timeZone: string;
}

export function Providers({ children, locale, messages, timeZone }: ProvidersProps) {
  return (
    <NextIntlClientProvider locale={locale} messages={messages} timeZone={timeZone}>
      <QueryProvider>
        <PrimeReactProvider>
          <ToastProvider>
            <AICapabilityProvider>
              {children}
              <CommandPalette />
            </AICapabilityProvider>
          </ToastProvider>
        </PrimeReactProvider>
      </QueryProvider>
    </NextIntlClientProvider>
  );
}
