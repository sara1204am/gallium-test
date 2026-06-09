// @vitest-environment jsdom
//
// Form Engine — Workbench screen RTL test.
//
// Light render test: every data/mutation hook is mocked (no network), so we
// assert the list renders forms (title + status + mono codes), the per-row delete
// is hidden for the common-fields master, and the "+ Add form" dropdown drives
// the Upload / Blank / Template flows — all under `dir="rtl"`. Messages come
// straight from the consolidated `en.json` (the workbench keys now live there).

import '@testing-library/jest-dom/vitest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ReactElement, ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import { ToastProvider } from '@/context/ToastContext';
import {
  cleanup,
  render,
  screen,
  fireEvent,
  type RenderResult,
} from '@testing-library/react';
import enMessages from '../../../../messages/en.json';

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
const createMutate = vi.fn();
const useCreateWorkbenchForm = vi.fn(() => ({
  mutate: createMutate,
  isPending: false,
}));
const seedMutate = vi.fn();
const useSeedFromTemplate = vi.fn(() => ({
  mutate: seedMutate,
  isPending: false,
}));
const useTemplates = vi.fn(() => ({
  data: [],
  isLoading: false,
  isError: false,
}));

vi.mock('../hooks/useFormEngine', () => ({
  useWorkbenchForms: () => useWorkbenchForms(),
  useServices: () => useServices(),
  useProjectOverview: () => useProjectOverview(),
  useDeleteWorkbenchForm: () => useDeleteWorkbenchForm(),
  useUploadFile: () => useUploadFile(),
  useCreateWorkbenchForm: () => useCreateWorkbenchForm(),
  useSeedFromTemplate: () => useSeedFromTemplate(),
  useTemplates: () => useTemplates(),
}));

// `next/navigation` — the screen reads `?component` / `?service` and pushes to
// the editor after a blank-form create / template-seed.
const routerPush = vi.fn();
vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(),
  useRouter: () => ({ push: routerPush }),
}));

// Import AFTER the mocks are registered.
import { Workbench } from './Workbench';

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function renderRtl(ui: ReactElement): RenderResult {
  const queryClient = new QueryClient({
    defaultOptions: { queries: { retry: false }, mutations: { retry: false } },
  });
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>
        <NextIntlClientProvider locale="ar" messages={enMessages}>
          <ToastProvider>
            <div dir="rtl">{children}</div>
          </ToastProvider>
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

  it('opens the "+ Add form" dropdown and closes on Escape', () => {
    useWorkbenchForms.mockReturnValue({
      data: [],
      isLoading: false,
      isError: false,
    });

    renderRtl(<Workbench />);

    // Hidden initially.
    expect(
      screen.queryByRole('menuitem', { name: /Upload a document/i }),
    ).not.toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: /Add form/i }));

    // All three items render.
    expect(
      screen.getByRole('menuitem', { name: /Upload a document/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('menuitem', { name: /Create blank form/i }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('menuitem', { name: /From template/i }),
    ).toBeInTheDocument();

    // Escape closes the menu.
    fireEvent.keyDown(document, { key: 'Escape' });
    expect(
      screen.queryByRole('menuitem', { name: /Upload a document/i }),
    ).not.toBeInTheDocument();
  });

  it('reveals the inline upload dropzone from the "Upload a document" menu item', () => {
    useWorkbenchForms.mockReturnValue({
      data: [],
      isLoading: false,
      isError: false,
    });

    renderRtl(<Workbench />);

    fireEvent.click(screen.getByRole('button', { name: /Add form/i }));
    fireEvent.click(
      screen.getByRole('menuitem', { name: /Upload a document/i }),
    );

    // The legacy dropzone surfaces just like the old toggle.
    expect(
      screen.getByText('Drop documents here or click to browse'),
    ).toBeInTheDocument();
  });

  it('creates a blank form with schema=[] and status=ready, then routes to the editor', () => {
    useWorkbenchForms.mockReturnValue({
      data: [],
      isLoading: false,
      isError: false,
    });
    // Simulate a successful create response (uid is what the editor URL uses).
    createMutate.mockImplementation((_input, opts) => {
      opts?.onSuccess?.({ id: 'wf_new', uid: '01234567' });
    });

    renderRtl(<Workbench />);

    fireEvent.click(screen.getByRole('button', { name: /Add form/i }));
    fireEvent.click(
      screen.getByRole('menuitem', { name: /Create blank form/i }),
    );

    // Dialog is visible; submit straight away (empty title is allowed).
    const createBtns = screen.getAllByRole('button', { name: /^Create$/i });
    fireEvent.click(createBtns[createBtns.length - 1]!);

    expect(createMutate).toHaveBeenCalledTimes(1);
    const [input] = createMutate.mock.calls[0]!;
    expect(input).toMatchObject({
      schema: [],
      status: 'ready',
      componentId: 'cmp_1',
    });
    // Empty title is normalized to `undefined` so the server can default it.
    expect(input.title).toBeUndefined();

    // Router was pushed to the editor route using the returned uid.
    expect(routerPush).toHaveBeenCalledWith(
      '/admin/form-engine/editor/01234567',
    );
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
