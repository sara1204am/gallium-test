// @vitest-environment jsdom
//
// Form Engine — Reviewer mode screen RTL test.
//
// Light render test: every data/mutation hook is mocked (no network). We assert
// the uid→form resolution (scan `useWorkbenchForms`, match `uid`), the
// field-by-field nav (prev/next advances the card + indicator), Confirm advances
// and bumps progress, and that finishing the last field enables Finish →
// `useApproveWorkbenchForm`. All under `dir="rtl"`. Messages merge the real
// `en.json` with this screen's still-pending `_pending/reviewer.json` keys.

import '@testing-library/jest-dom/vitest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ReactElement, ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider, type AbstractIntlMessages } from 'next-intl';
import {
  cleanup,
  render,
  screen,
  fireEvent,
  type RenderResult,
} from '@testing-library/react';
import enMessages from '../../../../messages/en.json';
import pendingReviewer from '../../../../messages/_pending/reviewer.json';

// ── Hook mocks ───────────────────────────────────────────────────────────────
const useWorkbenchForms = vi.fn();
const useWorkbenchForm = vi.fn();
const autosaveMutate = vi.fn();
const useAutosaveWorkbenchForm = vi.fn(() => ({ mutate: autosaveMutate }));
const approveMutate = vi.fn();
const useApproveWorkbenchForm = vi.fn(() => ({
  mutate: approveMutate,
  isPending: false,
}));

vi.mock('../hooks/useFormEngine', () => ({
  useWorkbenchForms: () => useWorkbenchForms(),
  useWorkbenchForm: (id: string | null) => useWorkbenchForm(id),
  useAutosaveWorkbenchForm: () => useAutosaveWorkbenchForm(),
  useApproveWorkbenchForm: () => useApproveWorkbenchForm(),
}));

// Import AFTER the mocks are registered.
import { Reviewer } from './Reviewer';

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

// `_pending` keys are flat (`formEngine.reviewer.x` / `…reviewer.types.x`);
// next-intl expects a nested tree, so expand them under `formEngine.reviewer`.
function buildMessages(): AbstractIntlMessages {
  const reviewer: AbstractIntlMessages = {};
  const types: Record<string, string> = {};
  for (const [k, v] of Object.entries(pendingReviewer)) {
    if (k.startsWith('formEngine.reviewer.types.')) {
      types[k.replace('formEngine.reviewer.types.', '')] = v as string;
    } else {
      reviewer[k.replace('formEngine.reviewer.', '')] = v as string;
    }
  }
  reviewer.types = types;
  return {
    ...(enMessages as AbstractIntlMessages),
    formEngine: {
      ...((enMessages as Record<string, AbstractIntlMessages>)
        .formEngine as AbstractIntlMessages),
      reviewer,
    },
  };
}

function renderRtl(ui: ReactElement): RenderResult {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>
        <NextIntlClientProvider locale="ar" messages={buildMessages()}>
          <div dir="rtl">{children}</div>
        </NextIntlClientProvider>
      </QueryClientProvider>
    );
  }
  return render(ui, { wrapper: Wrapper });
}

const SCHEMA = [
  { type: 'title', text: 'Section I', style: 'section' },
  { type: 'text', key: 'name', label: 'Applicant name', uid: 'aaaaaaaa' },
  {
    type: 'datetime',
    key: 'dob',
    label: 'Date of birth',
    uid: 'bbbbbbbb',
    showTime: false,
  },
] as const;

function makeForm(overrides: Record<string, unknown> = {}) {
  return {
    id: 'frm_1',
    projectId: 'prj_1',
    componentId: 'cmp_1',
    formId: 'arizona_barber',
    title: 'Arizona Barber Citizenship Form',
    titleI18n: null,
    uid: '1da64114',
    fileName: 'f.pdf',
    fileSize: 1,
    fileType: 'application/pdf',
    fileKey: 'k1',
    status: 'ready',
    serviceGroup: null,
    schema: SCHEMA,
    columns: [],
    choiceLists: {},
    choiceListMeta: {},
    detectedType: 'registration',
    detectedLanguages: ['en'],
    confidence: 0.92,
    fieldCount: 2,
    analyzeError: null,
    role: 'data-collection',
    pdfSettings: null,
    currentVersion: 1,
    reviewerApproved: false,
    reviewerApprovedAt: null,
    reviewerApprovedBy: null,
    note: null,
    softDelete: false,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: 0,
    ...overrides,
  };
}

describe('Reviewer', () => {
  it('resolves the uid to a form, navigates fields, and advances on Confirm under RTL', () => {
    const form = makeForm();
    useWorkbenchForms.mockReturnValue({
      data: [form],
      isLoading: false,
      isError: false,
    });
    useWorkbenchForm.mockReturnValue({
      data: form,
      isLoading: false,
      isError: false,
    });

    const { container } = renderRtl(<Reviewer formUid="1da64114" />);

    // The global progress counter (distinct from the nav indicator, which can
    // show the same text on the last field).
    const counter = () =>
      container.querySelector('.fe-rev-progress-counter')?.textContent?.trim();

    // Header resolves to the matched form's title.
    expect(
      screen.getByText('Arizona Barber Citizenship Form'),
    ).toBeInTheDocument();

    // Section sentinel skipped → 2 leaf fields. Starts on field 1 of 2.
    expect(screen.getByText('Field 1 of 2')).toBeInTheDocument();
    expect(
      (screen.getByLabelText('Field label') as HTMLInputElement).value,
    ).toBe('Applicant name');

    // Global progress starts at 0 / 2.
    expect(counter()).toBe('0 / 2');

    // Confirm advances to field 2 and bumps progress to 1 / 2.
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    expect(screen.getByText('Field 2 of 2')).toBeInTheDocument();
    expect(counter()).toBe('1 / 2');
    expect(
      (screen.getByLabelText('Field label') as HTMLInputElement).value,
    ).toBe('Date of birth');

    // RTL: rendered inside a dir="rtl" subtree.
    expect(container.querySelector('[dir="rtl"]')).toBeInTheDocument();
  });

  it('enables Finish only after every field is reviewed, then calls approve', () => {
    const form = makeForm();
    useWorkbenchForms.mockReturnValue({
      data: [form],
      isLoading: false,
      isError: false,
    });
    useWorkbenchForm.mockReturnValue({
      data: form,
      isLoading: false,
      isError: false,
    });

    const { container } = renderRtl(<Reviewer formUid="1da64114" />);

    const finishBtn = screen.getByRole('button', { name: /Finish review/i });
    expect(finishBtn).toBeDisabled();

    // Review both fields (Confirm field 1 → advances; N/A field 2).
    fireEvent.click(screen.getByRole('button', { name: 'Confirm' }));
    fireEvent.click(screen.getByRole('button', { name: 'N/A' }));

    // All reviewed → 2 / 2, Finish enabled.
    expect(
      container.querySelector('.fe-rev-progress-counter')?.textContent?.trim(),
    ).toBe('2 / 2');
    expect(finishBtn).toBeEnabled();

    fireEvent.click(finishBtn);
    expect(approveMutate).toHaveBeenCalledTimes(1);
    expect(approveMutate).toHaveBeenCalledWith('frm_1', expect.anything());
  });

  it('renders a not-found state when no form matches the uid', () => {
    useWorkbenchForms.mockReturnValue({
      data: [makeForm({ uid: 'deadbeef', id: 'other' })],
      isLoading: false,
      isError: false,
    });
    useWorkbenchForm.mockReturnValue({
      data: undefined,
      isLoading: false,
      isError: false,
    });

    renderRtl(<Reviewer formUid="1da64114" />);
    expect(
      screen.getByText("We couldn't find that form. It may have been deleted."),
    ).toBeInTheDocument();
  });
});
