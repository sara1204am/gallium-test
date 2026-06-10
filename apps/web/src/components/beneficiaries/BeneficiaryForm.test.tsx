// @vitest-environment jsdom
/**
 * `<BeneficiaryForm>` RTL tests (MF-1, Modal Forms).
 *
 * Strategy: mock the beneficiary API module so no real fetch runs; render the
 * chrome-agnostic body inside next-intl + a fresh QueryClient and assert the
 * §3.2 contract — Zod validation blocks an empty submit, a valid submit calls
 * `createBeneficiary` then `onDone`.
 */

import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import type { ReactElement, ReactNode } from 'react';
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, waitFor, type RenderResult } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NextIntlClientProvider } from 'next-intl';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ToastProvider } from '@/context/ToastContext';
import enMessages from '../../../messages/en.json';

// ─── Mock API ─────────────────────────────────────────────────────────────────

vi.mock('@/lib/api/beneficiary', () => ({
  createBeneficiary: vi.fn(),
  updateBeneficiary: vi.fn(),
  getBeneficiary: vi.fn(),
}));

// The catalog hook would otherwise fetch /api/catalogs; stub it.
vi.mock('@/components/beneficiaries/useBeneficiaryCatalogs', () => ({
  useBeneficiaryCatalogs: () => ({ options: {}, labelOf: () => '', isLoading: false }),
}));

import * as api from '@/lib/api/beneficiary';
import { BeneficiaryForm } from './BeneficiaryForm';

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
          <ToastProvider>{children}</ToastProvider>
        </NextIntlClientProvider>
      </QueryClientProvider>
    );
  }
  return render(ui, { wrapper: Wrapper });
}

// ─── Tests ────────────────────────────────────────────────────────────────────

describe('BeneficiaryForm', () => {
  it('blocks submit and shows validation errors when required fields are empty', async () => {
    const user = userEvent.setup();
    const onDone = vi.fn();
    renderForm(<BeneficiaryForm mode="create" onDone={onDone} />);

    await user.click(screen.getByRole('button', { name: 'Create beneficiary' }));

    // Zod validation fails — the mutation never fires.
    await waitFor(() => {
      expect(screen.getAllByText('This field is required.').length).toBeGreaterThan(0);
    });
    expect(api.createBeneficiary).not.toHaveBeenCalled();
    expect(onDone).not.toHaveBeenCalled();
  });

  it('submits a valid create payload and calls onDone', async () => {
    const user = userEvent.setup();
    const onDone = vi.fn();
    vi.mocked(api.createBeneficiary).mockResolvedValue({ id: 'b-1' } as Awaited<
      ReturnType<typeof api.createBeneficiary>
    >);

    renderForm(<BeneficiaryForm mode="create" onDone={onDone} />);

    await user.type(screen.getByLabelText(/First name/), 'Ada');
    await user.type(screen.getByLabelText(/Last name/), 'Lovelace');
    await user.type(screen.getByLabelText(/Email/), 'ada@example.com');
    await user.type(screen.getByLabelText(/Username/), 'ada_l');
    await user.type(screen.getByLabelText(/Password/), 'longpassword99!');

    await user.click(screen.getByRole('button', { name: 'Create beneficiary' }));

    await waitFor(() => expect(api.createBeneficiary).toHaveBeenCalledTimes(1));
    expect(api.createBeneficiary).toHaveBeenCalledWith(
      expect.objectContaining({
        firstName: 'Ada',
        lastName: 'Lovelace',
        email: 'ada@example.com',
        username: 'ada_l',
        password: 'longpassword99!',
      }),
    );
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
  });
});
