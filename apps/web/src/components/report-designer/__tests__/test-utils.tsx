// Report Designer (RD-1) — shared test harness for RTL component tests.
//
// Wraps a component with NextIntlClientProvider (real `en` messages) + a fresh
// QueryClient. Mock canvases are validated against the `@ga10/shared`
// `reportCanvasSchema` so the fixtures can never drift from the contract.

import type { ReactElement, ReactNode } from 'react';
import '@testing-library/jest-dom/vitest';
import { afterEach } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { cleanup, render, type RenderResult } from '@testing-library/react';
import { reportCanvasSchema, type ReportCanvas } from '@ga10/shared';
import enMessages from '../../../../messages/en.json';

// Vitest runs with `globals: false`, so unmount the DOM after each test.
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
          {children}
        </NextIntlClientProvider>
      </QueryClientProvider>
    );
  }
  return render(ui, { wrapper: Wrapper });
}

/** A schema-validated blank canvas with the five standard bands. */
export function makeCanvas(overrides: Partial<ReportCanvas> = {}): ReportCanvas {
  const base: ReportCanvas = {
    schemaVersion: 1,
    page: {
      size: 'A4',
      orientation: 'portrait',
      margins: { top: 40, right: 40, bottom: 40, left: 40 },
    },
    dataSources: [],
    variables: [],
    bands: [
      { kind: 'title', height: 96, elements: [] },
      { kind: 'pageHeader', height: 56, elements: [] },
      { kind: 'detail', height: 40, elements: [] },
      { kind: 'summary', height: 120, elements: [] },
      { kind: 'pageFooter', height: 40, elements: [] },
    ],
  };
  return reportCanvasSchema.parse({ ...base, ...overrides });
}

/** A canvas with one label element on the title band. */
export function makeCanvasWithElement(): ReportCanvas {
  const canvas = makeCanvas();
  const title = canvas.bands.find((b) => b.kind === 'title');
  if (title) {
    title.elements = [
      {
        id: '11111111-1111-4111-8111-111111111111',
        type: 'label',
        x: 16,
        y: 8,
        w: 200,
        h: 28,
        text: 'Report title',
      },
    ];
  }
  return reportCanvasSchema.parse(canvas);
}
