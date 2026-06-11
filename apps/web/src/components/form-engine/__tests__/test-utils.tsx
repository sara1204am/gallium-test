// Form Engine (Phase 3) — shared test harness for RTL component tests.
//
// Wraps a component with NextIntlClientProvider (real `en` messages) + a fresh
// QueryClient, mirroring the report-designer test harness. Vitest runs with
// `globals: false`, so the DOM is unmounted after each test.

import type { ReactElement, ReactNode } from 'react';
import '@testing-library/jest-dom/vitest';
import { afterEach } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { cleanup, render, type RenderResult } from '@testing-library/react';
import { ToastProvider } from '@/context/ToastContext';
import enMessages from '../../../../messages/en.json';

afterEach(() => {
  cleanup();
});

export function renderWithProviders(ui: ReactElement): RenderResult {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>
        <NextIntlClientProvider locale="en" messages={enMessages}>
          <ToastProvider>{children}</ToastProvider>
        </NextIntlClientProvider>
      </QueryClientProvider>
    );
  }
  return render(ui, { wrapper: Wrapper });
}
