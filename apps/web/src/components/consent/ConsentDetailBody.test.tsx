// @vitest-environment jsdom
/**
 * `<ConsentDetailBody>` RTL tests (MF-2, Modal Forms batch B).
 *
 * Strategy: mock the consent API; render the body inside next-intl + a fresh
 * QueryClient and assert:
 * 1. Loading state renders while fetching.
 * 2. Meta (status badge, acceptance count) renders after loading.
 * 3. The Translations tab and Acceptances tab switch.
 * 4. The toggle-active button calls setConsentActive.
 * 5. Save translation form calls upsertTranslation.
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

vi.mock('@/lib/api/consent', () => ({
  getConsentAgreement: vi.fn(),
  setConsentActive: vi.fn(),
  upsertTranslation: vi.fn(),
  listAcceptances: vi.fn(),
  createConsentAgreement: vi.fn(),
}));

import * as api from '@/lib/api/consent';
import type { ConsentAgreement } from '@/lib/api/consent';
import { ConsentDetailBody } from './ConsentDetailBody';

const AGREEMENT_FIXTURE: ConsentAgreement = {
  id: 'cag-1',
  versionId: 'v1.0',
  isActive: false,
  createdAt: new Date('2026-01-01T00:00:00Z').toISOString(),
  userId: 'u1',
  translations: [
    {
      id: 'tr-1',
      lang: 'en',
      title: 'Privacy Policy',
      content: 'You agree to our terms.',
      defaultLang: true,
      agreementId: 'cag-1',
    },
  ],
  _count: { acceptances: 5 },
  createdBy: { id: 'u1', firstName: 'Alice', lastName: 'Admin' },
};

afterEach(() => {
  cleanup();
});

beforeEach(() => {
  vi.clearAllMocks();
});

function renderDetail(ui: ReactElement): RenderResult {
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

describe('ConsentDetailBody', () => {
  it('shows a loading indicator while fetching', () => {
    vi.mocked(api.getConsentAgreement).mockReturnValue(new Promise(() => {}));
    renderDetail(<ConsentDetailBody id="cag-1" />);

    expect(screen.getByText(/loading/i)).toBeInTheDocument();
  });

  it('renders status badge and acceptance count after loading', async () => {
    vi.mocked(api.getConsentAgreement).mockResolvedValue(AGREEMENT_FIXTURE);

    renderDetail(<ConsentDetailBody id="cag-1" />);

    // Status badge (isActive: false → Inactive)
    expect(await screen.findByText('Inactive')).toBeInTheDocument();
    // Acceptance count
    expect(screen.getByText(/5 acceptances/i)).toBeInTheDocument();
  });

  it('shows the Translations tab content (existing translations)', async () => {
    vi.mocked(api.getConsentAgreement).mockResolvedValue(AGREEMENT_FIXTURE);

    renderDetail(<ConsentDetailBody id="cag-1" />);

    // After loading, Translations tab is active by default.
    await screen.findByText('Inactive');
    // The existing translation title appears.
    expect(screen.getByText('Privacy Policy')).toBeInTheDocument();
  });

  it('switches to the Acceptances tab when clicked', async () => {
    vi.mocked(api.getConsentAgreement).mockResolvedValue(AGREEMENT_FIXTURE);
    vi.mocked(api.listAcceptances).mockResolvedValue({ rows: [], nextCursor: null });

    const user = userEvent.setup();
    renderDetail(<ConsentDetailBody id="cag-1" />);

    await screen.findByText('Inactive');
    await user.click(screen.getByRole('button', { name: /acceptances/i }));

    // Acceptances tab: renders the "no acceptances" empty message.
    expect(await screen.findByText(/no acceptances recorded/i)).toBeInTheDocument();
  });

  it('calls setConsentActive when the activate/deactivate button is clicked', async () => {
    vi.mocked(api.getConsentAgreement).mockResolvedValue(AGREEMENT_FIXTURE);
    vi.mocked(api.setConsentActive).mockResolvedValue({ ...AGREEMENT_FIXTURE, isActive: true });

    const user = userEvent.setup();
    renderDetail(<ConsentDetailBody id="cag-1" />);

    await screen.findByText('Inactive');
    await user.click(screen.getByRole('button', { name: /activate/i }));

    await waitFor(() =>
      expect(api.setConsentActive).toHaveBeenCalledWith('cag-1', true),
    );
  });

  it('calls upsertTranslation when the translation form is submitted', async () => {
    vi.mocked(api.getConsentAgreement).mockResolvedValue(AGREEMENT_FIXTURE);
    vi.mocked(api.upsertTranslation).mockResolvedValue(undefined as unknown as never);

    const user = userEvent.setup();
    renderDetail(<ConsentDetailBody id="cag-1" />);

    await screen.findByText('Inactive');

    // Fill the "Add / update translation" form.
    const langInput = screen.getByPlaceholderText(/en, fr, es/i);
    await user.clear(langInput);
    await user.type(langInput, 'fr');

    await user.type(screen.getByLabelText(/title \*/i), 'Politique de confidentialité');
    await user.type(
      screen.getByLabelText(/content \*/i),
      'Vous acceptez nos conditions.',
    );

    await user.click(screen.getByRole('button', { name: /save translation/i }));

    await waitFor(() =>
      expect(api.upsertTranslation).toHaveBeenCalledWith(
        'cag-1',
        expect.objectContaining({ lang: 'fr' }),
      ),
    );
  });
});
