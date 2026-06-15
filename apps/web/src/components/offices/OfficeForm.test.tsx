// @vitest-environment jsdom
/**
 * `<OfficeForm>` RTL tests (MF-1, Modal Forms batch A).
 *
 * Strategy: mock the office API so no real fetch runs; render the
 * chrome-agnostic body inside next-intl + a fresh QueryClient and assert:
 * 1. Code field validation blocks submit when empty.
 * 2. A valid create payload calls `createOffice` then `onDone`.
 * 3. The `onDirtyChange` callback fires when a field is edited.
 * 4. In edit mode the component loads the record and populates the form.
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

// ─── Mock API ─────────────────────────────────────────────────────────────────

vi.mock('@/lib/api/office', () => ({
  createOffice: vi.fn(),
  updateOffice: vi.fn(),
  getOffice: vi.fn(),
  getOfficeStats: vi.fn().mockResolvedValue({
    beneficiaryCount: 0,
    documentCount: 0,
    contactCount: 0,
    userCount: 0,
    childCount: 0,
  }),
  listOffices: vi.fn().mockResolvedValue({ rows: [], total: 0 }),
  fillOfficeGps: vi.fn(),
  standardizeOfficeAddress: vi.fn(),
}));

// The form reads office types from this module; keep the real implementation.
vi.mock('@/context/ToastContext', () => ({
  useToast: () => ({
    success: vi.fn(),
    error: vi.fn(),
    info: vi.fn(),
    warn: vi.fn(),
    undo: vi.fn(),
  }),
}));

import * as api from '@/lib/api/office';
import type { OfficeRow } from '@/lib/api/office';
import { OfficeForm } from './OfficeForm';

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

describe('OfficeForm', () => {
  it('blocks submit and shows a code validation error when code is empty', async () => {
    const user = userEvent.setup();
    const onDone = vi.fn();
    renderForm(<OfficeForm mode="create" onDone={onDone} />);

    // The submit button exists
    const submitBtn = screen.getByRole('button', { name: /create office/i });
    await user.click(submitBtn);

    // Zod blocks the submit — createOffice never fires.
    await waitFor(() => {
      expect(api.createOffice).not.toHaveBeenCalled();
    });
    expect(onDone).not.toHaveBeenCalled();

    // A code-specific error message appears.
    expect(
      await screen.findByText(/letters, numbers, hyphens/i),
    ).toBeInTheDocument();
  });

  it('submits a valid create payload and calls onDone', async () => {
    const user = userEvent.setup();
    const onDone = vi.fn();

    const fakeOffice = {
      id: 'off-1',
      code: 'HQ',
      name: 'Headquarters',
      typeId: null,
      icon: null,
      countryCt: null,
      address: null,
      addressStreet: null,
      addressPostalCode: null,
      addressCity: null,
      addressCountry: null,
      regionCt: null,
      cityCt: null,
      gpsCoordinates: null,
      hours: null,
      phone: null,
      notes: null,
      officeDependencyId: null,
      softDelete: false,
      status: true,
      createdAt: new Date().toISOString(),
    } satisfies OfficeRow;
    vi.mocked(api.createOffice).mockResolvedValue(fakeOffice);

    renderForm(<OfficeForm mode="create" onDone={onDone} />);

    await user.type(screen.getByLabelText(/^Code/i), 'HQ');

    await user.click(screen.getByRole('button', { name: /create office/i }));

    await waitFor(() => expect(api.createOffice).toHaveBeenCalledTimes(1));
    expect(api.createOffice).toHaveBeenCalledWith(
      expect.objectContaining({ code: 'HQ' }),
    );
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
  });

  it('fires onDirtyChange(true) when the user edits a field', async () => {
    const user = userEvent.setup();
    const onDirtyChange = vi.fn();
    renderForm(
      <OfficeForm mode="create" onDone={vi.fn()} onDirtyChange={onDirtyChange} />,
    );

    // Initially clean — the callback might be called with false on mount.
    await user.type(screen.getByLabelText(/^Code/i), 'A');

    await waitFor(() => {
      const lastCall = onDirtyChange.mock.calls.at(-1);
      expect(lastCall?.[0]).toBe(true);
    });
  });

  it('loads existing data in edit mode and populates the form', async () => {
    const officeData = {
      id: 'off-2',
      code: 'BRANCH',
      name: 'Branch Office',
      typeId: null, // TODO(phase4): use OfficeType enum value
      icon: '🏢',
      countryCt: 'US',
      address: '123 Main St',
      addressStreet: null,
      addressPostalCode: null,
      addressCity: null,
      addressCountry: null,
      regionCt: 'CA',
      cityCt: 'San Francisco',
      gpsCoordinates: '37.77,-122.42',
      hours: null, // TODO(phase4): use OperatingHours[]
      phone: '+1-555-0001',
      notes: 'Main branch',
      officeDependencyId: null,
      softDelete: false,
      status: true,
      createdAt: new Date().toISOString(),
    } satisfies OfficeRow;
    vi.mocked(api.getOffice).mockResolvedValue(officeData);

    renderForm(<OfficeForm mode="edit" id="off-2" onDone={vi.fn()} />);

    // Wait for the query to resolve and the form to populate.
    const codeInput = await screen.findByDisplayValue('BRANCH');
    expect(codeInput).toBeInTheDocument();
  });

  it('calls updateOffice (not createOffice) on a valid edit submit', async () => {
    const officeData = {
      id: 'off-3',
      code: 'BR2',
      name: 'Branch 2',
      typeId: null,
      icon: null,
      countryCt: null,
      address: null,
      addressStreet: null,
      addressPostalCode: null,
      addressCity: null,
      addressCountry: null,
      regionCt: null,
      cityCt: null,
      gpsCoordinates: null,
      hours: null,
      phone: null,
      notes: null,
      officeDependencyId: null,
      softDelete: false,
      status: true,
      createdAt: new Date().toISOString(),
    } satisfies OfficeRow;
    vi.mocked(api.getOffice).mockResolvedValue(officeData);
    vi.mocked(api.updateOffice).mockResolvedValue({ ...officeData, name: 'Branch 2 Updated' });

    const user = userEvent.setup();
    const onDone = vi.fn();
    renderForm(<OfficeForm mode="edit" id="off-3" onDone={onDone} />);

    // Wait for data to load.
    await screen.findByDisplayValue('BR2');

    await user.click(screen.getByRole('button', { name: /save changes/i }));

    await waitFor(() => expect(api.updateOffice).toHaveBeenCalledTimes(1));
    expect(api.createOffice).not.toHaveBeenCalled();
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
  });
});
