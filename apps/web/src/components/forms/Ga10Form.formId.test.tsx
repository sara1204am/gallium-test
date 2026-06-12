// @vitest-environment jsdom
//
// Integration test for the `<Ga10Form formId>` resolve→render path (REQUIREMENTS
// R1 — "mount by ID alone"). The published-form resolve is mocked at the API
// boundary; this proves the formId path suspends, resolves the schema, and
// renders it through the SAME single door as the manual `schema` path — which is
// the convergence guarantee at the component level. (The full app-level
// author→publish→resolve→render flow is the Playwright e2e, which needs the live
// stack; the lowering/validation half of convergence is proven purely in
// `@ga10/shared/forms/convergence.test.ts`.)

import '@testing-library/jest-dom/vitest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { Suspense, type ReactElement, type ReactNode } from 'react';
import { NextIntlClientProvider } from 'next-intl';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, render, screen, fireEvent, waitFor } from '@testing-library/react';
import enMessages from '../../../messages/en.json';

vi.mock('@/hooks/useFormAutosave', () => ({
  useFormAutosave: () => ({
    hasDraft: false,
    restoreDraft: vi.fn().mockResolvedValue(null),
    clearDraft: vi.fn().mockResolvedValue(undefined),
    dismissDraft: vi.fn(),
  }),
}));
vi.mock('@/hooks/useAIAutoSuggest', () => ({
  useAIAutoSuggest: () => ({
    loading: false,
    error: null,
    fetchSuggestions: vi.fn().mockResolvedValue([]),
    recordSelection: vi.fn().mockResolvedValue(undefined),
  }),
}));
vi.mock('@/lib/api/form-engine', () => ({
  resolveForm: vi.fn().mockResolvedValue({
    formId: 'form-123',
    slug: 'intake',
    version: 1,
    schema: [
      { name: 'firstName', type: 'text', label: 'First name', required: true },
      { name: 'country', type: 'select', label: 'Country', catalog: { catalog: 'countries' } },
    ],
    catalogs: { countries: [{ value: 'US', label: 'United States' }] },
    columns: [],
    i18n: {},
    initialValues: { firstName: 'Seed' },
  }),
}));

import { Ga10Form } from './Ga10Form';

afterEach(() => cleanup());

function wrap(ui: ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={qc}>
        <NextIntlClientProvider locale="en" messages={enMessages}>
          <Suspense fallback={<div>loading…</div>}>{children}</Suspense>
        </NextIntlClientProvider>
      </QueryClientProvider>
    );
  }
  return render(ui, { wrapper: Wrapper });
}

describe('<Ga10Form formId> — resolve → render by id (R1)', () => {
  it('resolves the published schema and renders it (with resolved catalogs + prefill)', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    wrap(<Ga10Form formId="form-123" onSubmit={onSubmit} />);

    // Suspends, then renders the resolved schema's fields.
    await waitFor(() => expect(screen.getByText('First name')).toBeInTheDocument());
    expect(screen.getByText('Country')).toBeInTheDocument();
    // Prefill from the resolver's initialValues reached the input.
    expect(screen.getByDisplayValue('Seed')).toBeInTheDocument();
  });

  it('submits values captured from the resolved form', async () => {
    const onSubmit = vi.fn().mockResolvedValue(undefined);
    wrap(<Ga10Form formId="form-123" onSubmit={onSubmit} />);
    await waitFor(() => expect(screen.getByText('First name')).toBeInTheDocument());

    fireEvent.click(screen.getByRole('button', { name: /submit/i }));
    await waitFor(() => expect(onSubmit).toHaveBeenCalledTimes(1));
    expect(onSubmit).toHaveBeenCalledWith(expect.objectContaining({ firstName: 'Seed' }));
  });
});
