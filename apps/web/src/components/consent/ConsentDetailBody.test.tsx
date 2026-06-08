// @vitest-environment jsdom
/**
 * `<ConsentDetailBody>` RTL smoke test. Mocks the consent API + router, renders
 * inside next-intl + a fresh QueryClient, and asserts the header + tabs render
 * after loading and that the active toggle reaches the API.
 */
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { ReactElement, ReactNode } from 'react';
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, waitFor, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { NextIntlClientProvider } from 'next-intl';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import enMessages from '../../../messages/en.json';

vi.mock('next/navigation', () => ({ useRouter: () => ({ push: vi.fn(), replace: vi.fn() }) }));

vi.mock('@/lib/api/consent', async () => {
  const actual = await vi.importActual<typeof import('@/lib/api/consent')>('@/lib/api/consent');
  return {
    ...actual,
    getConsentAgreement: vi.fn(),
    setConsentActive: vi.fn(),
    upsertTranslation: vi.fn(),
    setDefaultTranslation: vi.fn(),
    deleteTranslation: vi.fn(),
    bumpAgreement: vi.fn(),
    listAcceptances: vi.fn(),
    exportAcceptancesCSV: vi.fn(),
    listPending: vi.fn(),
    aiDraftAgreement: vi.fn(),
    aiImproveContent: vi.fn(),
    aiAuditContent: vi.fn(),
    aiTranslateContent: vi.fn(),
  };
});

import * as api from '@/lib/api/consent';
import type { ConsentAgreement } from '@/lib/api/consent';
import { ConsentDetailBody } from './ConsentDetailBody';

const AGREEMENT: ConsentAgreement = {
  id: 'cag-1',
  versionId: 'staff-1.0',
  audience: 'staff',
  isActive: false,
  expiresAt: null,
  parentId: null,
  parent: null,
  children: [],
  createdAt: new Date('2026-01-01T00:00:00Z').toISOString(),
  updatedAt: new Date('2026-01-01T00:00:00Z').toISOString(),
  translations: [
    { id: 'tr-1', lang: 'en', title: 'Privacy Policy', content: '<p>You agree.</p>', defaultLang: true, agreementId: 'cag-1' },
  ],
  _count: { acceptances: 5 },
  createdBy: { id: 'u1', firstName: 'Alice', lastName: 'Admin' },
};

function renderBody(ui: ReactElement) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false } } });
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

beforeEach(() => {
  vi.mocked(api.getConsentAgreement).mockResolvedValue(AGREEMENT);
  vi.mocked(api.listPending).mockResolvedValue([]);
  vi.mocked(api.setConsentActive).mockResolvedValue({ ...AGREEMENT, isActive: true });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('ConsentDetailBody', () => {
  it('renders the version id and tabs after loading', async () => {
    renderBody(<ConsentDetailBody id="cag-1" />);
    expect(await screen.findByRole('heading', { name: 'staff-1.0' })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Translations/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Acceptances/ })).toBeInTheDocument();
    expect(screen.getByRole('button', { name: /Pending/ })).toBeInTheDocument();
  });

  it('activates the agreement (confirm → setConsentActive)', async () => {
    const user = userEvent.setup();
    renderBody(<ConsentDetailBody id="cag-1" />);
    await screen.findByRole('heading', { name: 'staff-1.0' });
    await user.click(screen.getByTestId('detail-activate'));
    // Confirm dialog → Activate (scope to the dialog to avoid the header button)
    const dialog = await screen.findByRole('dialog');
    await user.click(within(dialog).getByRole('button', { name: /Activate/ }));
    await waitFor(() => expect(api.setConsentActive).toHaveBeenCalledWith('cag-1', true));
  });
});
