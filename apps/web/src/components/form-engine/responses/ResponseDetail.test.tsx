// @vitest-environment jsdom
import '@testing-library/jest-dom/vitest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ReactElement, ReactNode } from 'react';
import { NextIntlClientProvider } from 'next-intl';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import enMessages from '../../../../messages/en.json';

vi.mock('@/lib/api/form-engine', () => ({
  resolveForm: vi.fn().mockResolvedValue({
    formId: 'f1',
    slug: 'intake',
    version: 1,
    schema: [{ name: 'firstName', type: 'text', label: 'First name' }],
    catalogs: {},
    columns: [],
    i18n: {},
    initialValues: null,
  }),
}));

import { ResponseDetailButton } from './ResponseDetail';

afterEach(() => cleanup());

function wrap(ui: ReactElement) {
  const qc = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={qc}>
        <NextIntlClientProvider locale="en" messages={enMessages}>
          {children}
        </NextIntlClientProvider>
      </QueryClientProvider>
    );
  }
  return render(ui, { wrapper: Wrapper });
}

describe('<ResponseDetailButton> — read-only response detail (R14)', () => {
  it('opens a dialog and renders the response read-only against the resolved schema', async () => {
    wrap(<ResponseDetailButton formId="f1" values={{ firstName: 'Ada' }} />);

    // The dialog is closed initially.
    expect(screen.queryByText('Response detail')).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /view/i }));

    // Resolves the schema and renders the value in read-only (view) mode.
    await waitFor(() => expect(screen.getByText('First name')).toBeInTheDocument());
    expect(screen.getByText('Ada')).toBeInTheDocument();
    // No interactive submit button in view mode.
    expect(screen.queryByRole('button', { name: /submit/i })).not.toBeInTheDocument();
  });
});
