// @vitest-environment jsdom
//
// Form Engine — Workbench screen RTL test.
//
// Light render test: every data/mutation hook is mocked (no network), so we
// assert the list renders forms (title + status + mono codes), the per-row delete
// is hidden for the common-fields master, and the "Upload documents" toggle
// reveals the inline dropzone — all under `dir="rtl"`. Messages merge the real
// `en.json` with this screen's still-pending `_pending/workbench.json` keys.

import '@testing-library/jest-dom/vitest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ReactElement, ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import {
  cleanup,
  render,
  screen,
  fireEvent,
  type RenderResult,
} from '@testing-library/react';
import enMessages from '../../../../messages/en.json';
import pendingWorkbench from '../../../../messages/_pending/workbench.json';

// ── Hook mocks ───────────────────────────────────────────────────────────────
const useWorkbenchForms = vi.fn();
const useServices = vi.fn(() => ({ data: [] }));
const useProjectOverview = vi.fn(() => ({
  data: { project: { activeComponentId: 'cmp_1' }, components: [] },
}));
const deleteMutate = vi.fn();
const useDeleteWorkbenchForm = vi.fn(() => ({ mutate: deleteMutate }));
const uploadMutate = vi.fn();
const useUploadFile = vi.fn(() => ({ mutate: uploadMutate, isPending: false }));

vi.mock('../hooks/useFormEngine', () => ({
  useWorkbenchForms: () => useWorkbenchForms(),
  useServices: () => useServices(),
  useProjectOverview: () => useProjectOverview(),
  useDeleteWorkbenchForm: () => useDeleteWorkbenchForm(),
  useUploadFile: () => useUploadFile(),
}));

// `next/navigation` — the screen reads `?component` / `?service`.
vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(),
}));

// Import AFTER the mocks are registered.
import { Workbench } from './Workbench';

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

// `_pending` keys are flat (`formEngine.workbench.x`); next-intl expects a nested
// tree, so expand them under the existing `formEngine` namespace.
function buildMessages() {
  const workbench: Record<string, string> = {};
  for (const [k, v] of Object.entries(pendingWorkbench)) {
    workbench[k.replace('formEngine.workbench.', '')] = v as string;
  }
  return {
    ...enMessages,
    formEngine: {
      ...((enMessages as Record<string, unknown>).formEngine as object),
      workbench,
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

function makeForm(overrides: Record<string, unknown> = {}) {
  return {
    id: 'frm_1',
    projectId: 'prj_1',
    componentId: 'cmp_1',
    formId: 'arizona_barber_citizenship',
    title: 'Arizona Barber Citizenship Form',
    titleI18n: null,
    uid: '1da64114',
    fileName: 'Arizona Barber Citizenship Form - Jul 2018.pdf',
    fileSize: 95232,
    fileType: 'application/pdf',
    fileKey: 'k1',
    status: 'ready',
    serviceGroup: null,
    schema: [],
    columns: [],
    choiceLists: {},
    choiceListMeta: {},
    detectedType: 'registration',
    detectedLanguages: ['en'],
    confidence: 0.92,
    fieldCount: 17,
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

describe('Workbench', () => {
  it('renders the form list with status + mono codes, hiding delete for the common-fields master, under RTL', () => {
    useWorkbenchForms.mockReturnValue({
      data: [
        makeForm(),
        makeForm({
          id: 'frm_common',
          formId: 'general_information_seed',
          title: 'General Information',
          uid: '01234567',
          role: 'common-fields',
          status: 'analyzed',
        }),
      ],
      isLoading: false,
      isError: false,
    });

    const { container } = renderRtl(<Workbench />);

    // Both rows render with titles + mono identity codes.
    expect(screen.getByText('Arizona Barber Citizenship Form')).toBeInTheDocument();
    expect(screen.getByText('General Information')).toBeInTheDocument();
    expect(screen.getByText('1da64114')).toBeInTheDocument();
    expect(screen.getByText('01234567')).toBeInTheDocument();

    // The common-fields master shows the "Common" badge and no Delete button…
    expect(screen.getByText('Common')).toBeInTheDocument();
    // …so exactly one Delete button exists (the data-collection row).
    expect(screen.getAllByRole('button', { name: /Delete form/i })).toHaveLength(1);

    // RTL: the screen renders inside a dir="rtl" subtree.
    expect(container.querySelector('[dir="rtl"]')).toBeInTheDocument();
  });

  it('toggles the inline upload dropzone via the toolbar button', () => {
    useWorkbenchForms.mockReturnValue({
      data: [],
      isLoading: false,
      isError: false,
    });

    renderRtl(<Workbench />);

    // Hidden initially.
    expect(
      screen.queryByText('Drop documents here or click to browse'),
    ).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Upload documents/i }));

    // Revealed after the toggle.
    expect(
      screen.getByText('Drop documents here or click to browse'),
    ).toBeInTheDocument();
    // The button label flips to "Hide upload".
    expect(
      screen.getByRole('button', { name: /Hide upload/i }),
    ).toBeInTheDocument();
  });

  it('shows the empty detail prompt when nothing is selected', () => {
    useWorkbenchForms.mockReturnValue({
      data: [makeForm()],
      isLoading: false,
      isError: false,
    });

    renderRtl(<Workbench />);
    expect(
      screen.getByText('Select a form to see its ingest pipeline and details.'),
    ).toBeInTheDocument();
  });
});
