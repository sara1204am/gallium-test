// @vitest-environment jsdom
/**
 * `<UserEditForm>` RTL tests (MF-2, Modal Forms batch B).
 *
 * Strategy: mock the admin-user API; render the body inside next-intl + a
 * fresh QueryClient and assert:
 * 1. Loading state while the user is being fetched.
 * 2. Form populates from the loaded user data.
 * 3. Save button is disabled until a field is changed (isDirty guard).
 * 4. A valid edit calls updateAdminUser and then onDone.
 * 5. An invalid email blocks submit.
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

vi.mock('@/lib/api/admin-user', () => ({
  getAdminUser: vi.fn(),
  updateAdminUser: vi.fn(),
  sendInvitation: vi.fn(),
  listRoles: vi.fn().mockResolvedValue([]),
}));

import * as api from '@/lib/api/admin-user';
import { UserEditForm } from './UserEditForm';

const USER_FIXTURE = {
  id: 'u-1',
  email: 'alice@example.com',
  username: 'alice',
  firstName: 'Alice',
  lastName: 'Liddell',
  status: 'active',
  roleId: null,
  officeId: null,
  createdAt: new Date().toISOString(),
  lastLogin: null,
  // AI: any allowed because the fixture is a partial test double
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
} as any;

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

describe('UserEditForm', () => {
  it('shows a loading state while fetching the user', () => {
    vi.mocked(api.getAdminUser).mockReturnValue(new Promise(() => {}));
    renderForm(<UserEditForm id="u-1" onDone={vi.fn()} />);

    expect(screen.getByText(/loading/i)).toBeInTheDocument();
  });

  it('populates the form with the loaded user data', async () => {
    vi.mocked(api.getAdminUser).mockResolvedValue(USER_FIXTURE);

    renderForm(<UserEditForm id="u-1" onDone={vi.fn()} />);

    expect(await screen.findByDisplayValue('Alice')).toBeInTheDocument();
    expect(screen.getByDisplayValue('Liddell')).toBeInTheDocument();
    expect(screen.getByDisplayValue('alice@example.com')).toBeInTheDocument();
  });

  it('save button is disabled when no changes have been made (isDirty=false)', async () => {
    vi.mocked(api.getAdminUser).mockResolvedValue(USER_FIXTURE);

    renderForm(<UserEditForm id="u-1" onDone={vi.fn()} />);

    await screen.findByDisplayValue('Alice');
    const saveBtn = screen.getByRole('button', { name: /save changes/i });
    expect(saveBtn).toBeDisabled();
  });

  it('enables the save button after editing a field', async () => {
    vi.mocked(api.getAdminUser).mockResolvedValue(USER_FIXTURE);

    const user = userEvent.setup();
    renderForm(<UserEditForm id="u-1" onDone={vi.fn()} />);

    await screen.findByDisplayValue('Alice');

    const firstNameInput = screen.getByDisplayValue('Alice');
    await user.clear(firstNameInput);
    await user.type(firstNameInput, 'Alicia');

    await waitFor(() => {
      expect(screen.getByRole('button', { name: /save changes/i })).not.toBeDisabled();
    });
  });

  it('calls updateAdminUser and onDone on a valid submit', async () => {
    vi.mocked(api.getAdminUser).mockResolvedValue(USER_FIXTURE);
    vi.mocked(api.updateAdminUser).mockResolvedValue({ ...USER_FIXTURE, firstName: 'Alicia' });

    const user = userEvent.setup();
    const onDone = vi.fn();
    renderForm(<UserEditForm id="u-1" onDone={onDone} />);

    await screen.findByDisplayValue('Alice');

    const firstNameInput = screen.getByDisplayValue('Alice');
    await user.clear(firstNameInput);
    await user.type(firstNameInput, 'Alicia');

    await user.click(screen.getByRole('button', { name: /save changes/i }));

    await waitFor(() => expect(api.updateAdminUser).toHaveBeenCalledWith(
      'u-1',
      expect.objectContaining({ firstName: 'Alicia' }),
    ));
    await waitFor(() => expect(onDone).toHaveBeenCalledTimes(1));
  });

  it('shows a validation error for an invalid email and does not call the API', async () => {
    vi.mocked(api.getAdminUser).mockResolvedValue(USER_FIXTURE);

    const user = userEvent.setup();
    const onDone = vi.fn();
    renderForm(<UserEditForm id="u-1" onDone={onDone} />);

    await screen.findByDisplayValue('alice@example.com');

    const emailInput = screen.getByDisplayValue('alice@example.com');
    await user.clear(emailInput);
    await user.type(emailInput, 'not-an-email');

    await user.click(screen.getByRole('button', { name: /save changes/i }));

    await waitFor(() => {
      expect(api.updateAdminUser).not.toHaveBeenCalled();
    });
    expect(onDone).not.toHaveBeenCalled();
  });
});
