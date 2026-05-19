// @vitest-environment jsdom
/**
 * `<CatalogForm>` RTL tests (MF-1, Modal Forms batch A).
 *
 * Strategy: mock the catalog API and the TranslationEditor (complex i18n UI)
 * so no real fetch runs; render the chrome-agnostic body inside next-intl +
 * a fresh QueryClient and assert:
 * 1. An invalid code (uppercase / spaces) blocks submit.
 * 2. A valid code calls `createCatalog` then `onDone`.
 * 3. The `onDirtyChange` callback fires when a field is edited.
 */

import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import type { ReactElement, ReactNode } from 'react';
import '@testing-library/jest-dom/vitest';
import {
  cleanup,
  render,
  screen,
  waitFor,
  type RenderResult,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NextIntlClientProvider } from 'next-intl';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import enMessages from '../../../messages/en.json';

// ─── Mocks ────────────────────────────────────────────────────────────────────

vi.mock('@/lib/api/catalog', () => ({
  createCatalog: vi.fn(),
}));

// TranslationEditor is a complex AI-backed UI — stub it as a simple no-op.
vi.mock('@/components/catalog/TranslationEditor', () => ({
  TranslationEditor: ({ label }: { label: string }) => (
    <div data-testid={`translation-editor-${label.toLowerCase().replace(/\s/g, '-')}`}>
      {label}
    </div>
  ),
}));

import * as api from '@/lib/api/catalog';
import { CatalogForm } from './CatalogForm';

afterEach(() => {
  cleanup();
});

beforeEach(() => {
  vi.clearAllMocks();
});

function renderForm(ui: ReactElement): RenderResult {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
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

// ─── Tests ────────────────────────────────────────────────────────────────────

describe('CatalogForm', () => {
  it('renders the code field and submit button', () => {
    renderForm(<CatalogForm mode="create" onDone={vi.fn()} />);

    expect(screen.getByLabelText(/^Code/i)).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /create catalog/i })).toBeInTheDocument();
  });

  it('blocks submit when code is empty (createCatalog is not called)', async () => {
    const user = userEvent.setup();
    const onDone = vi.fn();
    renderForm(<CatalogForm mode="create" onDone={onDone} />);

    await user.click(screen.getByRole('button', { name: /create catalog/i }));

    // Zod validation fires — createCatalog must not have been called.
    await waitFor(() => {
      expect(api.createCatalog).not.toHaveBeenCalled();
    });
    expect(onDone).not.toHaveBeenCalled();
  });

  it('blocks submit when the code contains uppercase letters', async () => {
    const user = userEvent.setup();
    const onDone = vi.fn();
    renderForm(<CatalogForm mode="create" onDone={onDone} />);

    await user.type(screen.getByLabelText(/^Code/i), 'UPPER_CASE');
    await user.click(screen.getByRole('button', { name: /create catalog/i }));

    await waitFor(() => {
      expect(api.createCatalog).not.toHaveBeenCalled();
    });
  });

  it('calls createCatalog and onDone on a valid submit', async () => {
    const user = userEvent.setup();
    const onDone = vi.fn();
    vi.mocked(api.createCatalog).mockResolvedValue({
      id: 'cat-1',
      code: 'country',
      name: null,
      nameTranslations: null,
      officeId: null,
      createdAt: new Date().toISOString(),
    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    } as any);

    renderForm(<CatalogForm mode="create" onDone={onDone} />);

    await user.type(screen.getByLabelText(/^Code/i), 'country');
    await user.click(screen.getByRole('button', { name: /create catalog/i }));

    await waitFor(() => expect(api.createCatalog).toHaveBeenCalledTimes(1));
    expect(api.createCatalog).toHaveBeenCalledWith(
      expect.objectContaining({ code: 'country' }),
    );
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
  });

  it('fires onDirtyChange(true) when the user edits the code field', async () => {
    const user = userEvent.setup();
    const onDirtyChange = vi.fn();
    renderForm(
      <CatalogForm mode="create" onDone={vi.fn()} onDirtyChange={onDirtyChange} />,
    );

    await user.type(screen.getByLabelText(/^Code/i), 'a');

    await waitFor(() => {
      const lastCall = onDirtyChange.mock.calls.at(-1);
      expect(lastCall?.[0]).toBe(true);
    });
  });
});
