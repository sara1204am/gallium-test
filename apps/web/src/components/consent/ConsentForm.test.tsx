// @vitest-environment jsdom
/**
 * `<ConsentForm>` RTL tests (MF-2, Modal Forms batch B).
 *
 * Strategy: mock the consent API; render the chrome-agnostic body inside
 * next-intl + a fresh QueryClient and assert:
 * 1. Empty versionId blocks submit.
 * 2. Valid versionId calls createConsentAgreement and then onDone.
 */

import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import type { ReactElement, ReactNode } from 'react';
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NextIntlClientProvider } from 'next-intl';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import enMessages from '../../../messages/en.json';

// ─── Mocks ────────────────────────────────────────────────────────────────────

vi.mock('@/lib/api/consent', () => ({
  createConsentAgreement: vi.fn(),
}));

import * as api from '@/lib/api/consent';
import { ConsentForm } from './ConsentForm';

afterEach(() => { cleanup(); });
beforeEach(() => { vi.clearAllMocks(); });

function renderForm(ui: ReactElement) {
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

describe('ConsentForm', () => {
  it('blocks submit when versionId is empty', async () => {
    const user = userEvent.setup();
    const onDone = vi.fn();
    renderForm(<ConsentForm onDone={onDone} />);

    const submitBtn = screen.getByRole('button', { name: /create agreement/i });
    await user.click(submitBtn);

    await waitFor(() => {
      expect(api.createConsentAgreement).not.toHaveBeenCalled();
    });
    expect(onDone).not.toHaveBeenCalled();
  });

  it('calls createConsentAgreement and onDone on a valid submit', async () => {
    const user = userEvent.setup();
    const onDone = vi.fn();
    vi.mocked(api.createConsentAgreement).mockResolvedValue({
      id: 'cag-1',
      versionId: 'v1.0',
      isActive: false,
      createdAt: new Date().toISOString(),
      userId: 'u1',
      translations: [],
      _count: { acceptances: 0 },
      createdBy: { id: 'u1', firstName: null, lastName: null },
    });

    renderForm(<ConsentForm onDone={onDone} />);

    const versionInput = screen.getByRole('textbox', { name: /version id/i });
    await user.type(versionInput, 'v1.0');

    const submitBtn = screen.getByRole('button', { name: /create agreement/i });
    await user.click(submitBtn);

    await waitFor(() => {
      expect(api.createConsentAgreement).toHaveBeenCalledWith({ versionId: 'v1.0' });
    });

    await waitFor(() => {
      expect(onDone).toHaveBeenCalledOnce();
    });
  });
});
