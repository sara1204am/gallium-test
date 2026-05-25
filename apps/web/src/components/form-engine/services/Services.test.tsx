// @vitest-environment jsdom
//
// Form Engine — Services screen RTL test.
//
// Light render test: every data/mutation hook is mocked (no network), so we
// assert the service list renders with a "+ New service" button, the empty list
// state, that selecting a service opens the ServiceFormMatrix (Assigned forms
// section + the assigned-forms table with a StatusBadge), the empty detail
// prompt, and that "Assign forms" opens the assignment dialog listing only
// ready/approved forms — all under `dir="rtl"`. Messages merge the real `en.json`
// with this screen's still-pending `_pending/services-screen.json` keys.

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
  within,
  type RenderResult,
} from '@testing-library/react';
import enMessages from '../../../../messages/en.json';
import pendingServices from '../../../../messages/_pending/services-screen.json';

// ── Hook mocks ───────────────────────────────────────────────────────────────
const useServices = vi.fn<() => { data?: unknown[]; isLoading: boolean; isError: boolean }>();
const useServiceForms = vi.fn<() => { data: string[] }>(() => ({ data: [] }));
const useWorkbenchForms = vi.fn<() => { data: unknown[] }>(() => ({ data: [] }));
const useProjectOverview = vi.fn(() => ({
  data: {
    project: { activeComponentId: 'cmp_1', languages: ['en', 'fr'] },
    components: [],
  },
}));
const createMutate = vi.fn();
const updateMutate = vi.fn();
const deleteMutate = vi.fn();
const setFormsMutate = vi.fn();
const useCreateService = vi.fn(() => ({ mutate: createMutate, isPending: false }));
const useUpdateService = vi.fn(() => ({ mutate: updateMutate, isPending: false }));
const useDeleteService = vi.fn(() => ({ mutate: deleteMutate, isPending: false }));
const useSetServiceForms = vi.fn(() => ({
  mutate: setFormsMutate,
  isPending: false,
}));

vi.mock('../hooks/useFormEngine', () => ({
  useServices: () => useServices(),
  useServiceForms: () => useServiceForms(),
  useWorkbenchForms: () => useWorkbenchForms(),
  useProjectOverview: () => useProjectOverview(),
  useCreateService: () => useCreateService(),
  useUpdateService: () => useUpdateService(),
  useDeleteService: () => useDeleteService(),
  useSetServiceForms: () => useSetServiceForms(),
}));

// `next/navigation` — the screen reads `?component`.
vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(),
}));

// Import AFTER the mocks are registered.
import { Services } from './Services';

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

// `_pending` keys are flat (`formEngine.services.x`); next-intl expects a nested
// tree, so expand them under the existing `formEngine` namespace.
function buildMessages() {
  const services: Record<string, string> = {};
  for (const [k, v] of Object.entries(pendingServices)) {
    services[k.replace('formEngine.services.', '')] = v as string;
  }
  return {
    ...enMessages,
    formEngine: {
      ...((enMessages as Record<string, unknown>).formEngine as object),
      services,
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

function makeService(overrides: Record<string, unknown> = {}) {
  return {
    id: 'svc_1',
    projectId: 'prj_1',
    componentId: 'cmp_1',
    name: 'Medical intake',
    description: '',
    isDefault: false,
    color: '#3b82f6',
    icon: null,
    tabLabel: null,
    nameI18n: null,
    tabLabelI18n: null,
    descriptionI18n: null,
    formIds: [],
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: 0,
    ...overrides,
  };
}

function makeForm(overrides: Record<string, unknown> = {}) {
  return {
    id: 'frm_1',
    projectId: 'prj_1',
    componentId: 'cmp_1',
    formId: 'medical_intake',
    title: 'Medical Intake Form',
    titleI18n: null,
    uid: 'aaaa1111',
    fileName: '',
    fileSize: 0,
    fileType: '',
    fileKey: null,
    status: 'ready',
    serviceGroup: null,
    schema: [],
    columns: [],
    choiceLists: {},
    choiceListMeta: {},
    detectedType: null,
    detectedLanguages: null,
    confidence: null,
    fieldCount: 0,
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

describe('Services', () => {
  it('shows the empty list state and a New service button, under RTL', () => {
    useServices.mockReturnValue({ data: [], isLoading: false, isError: false });

    const { container } = renderRtl(<Services />);

    expect(screen.getByText('No services yet.')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: /New service/i }),
    ).toBeInTheDocument();
    // Empty detail prompt.
    expect(
      screen.getByText('Select a service from the list.'),
    ).toBeInTheDocument();
    // RTL: rendered inside a dir="rtl" subtree.
    expect(container.querySelector('[dir="rtl"]')).toBeInTheDocument();
  });

  it('renders service rows and opens the matrix on select with assigned forms + status', () => {
    useServices.mockReturnValue({
      data: [makeService()],
      isLoading: false,
      isError: false,
    });
    useServiceForms.mockReturnValue({ data: ['frm_1'] });
    useWorkbenchForms.mockReturnValue({ data: [makeForm()] });

    const { container } = renderRtl(<Services />);

    const rows = container.querySelectorAll('.fe-svc-row');
    expect(rows).toHaveLength(1);
    expect(rows[0]).toHaveTextContent('Medical intake');

    // Select the service row.
    fireEvent.click(screen.getByRole('button', { name: /Medical intake/i }));

    // The matrix shows the Assigned forms section + the assigned form row.
    expect(screen.getByText('Assigned forms')).toBeInTheDocument();
    expect(screen.getByText('Medical Intake Form')).toBeInTheDocument();
    // The status badge renders the form's lifecycle status.
    expect(screen.getByText('Ready')).toBeInTheDocument();
  });

  it('opens the Assign-forms dialog listing only ready/approved forms', () => {
    useServices.mockReturnValue({
      data: [makeService()],
      isLoading: false,
      isError: false,
    });
    useServiceForms.mockReturnValue({ data: [] });
    useWorkbenchForms.mockReturnValue({
      data: [
        makeForm({ id: 'frm_1', title: 'Ready Form', status: 'ready' }),
        makeForm({ id: 'frm_2', title: 'Approved Form', status: 'approved' }),
        makeForm({ id: 'frm_3', title: 'Uploaded Form', status: 'uploaded' }),
      ],
    });

    renderRtl(<Services />);

    fireEvent.click(screen.getByRole('button', { name: /Medical intake/i }));
    fireEvent.click(screen.getByRole('button', { name: /Assign forms/i }));

    const dialog = screen.getByRole('dialog');
    // Ready + approved are assignable; the uploaded form is filtered out.
    expect(within(dialog).getByText('Ready Form')).toBeInTheDocument();
    expect(within(dialog).getByText('Approved Form')).toBeInTheDocument();
    expect(within(dialog).queryByText('Uploaded Form')).not.toBeInTheDocument();
  });

  it('opens the create dialog from the "+ New service" button', () => {
    useServices.mockReturnValue({ data: [], isLoading: false, isError: false });

    renderRtl(<Services />);

    fireEvent.click(screen.getByRole('button', { name: /New service/i }));

    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByLabelText(/Service name/i)).toBeInTheDocument();
  });
});
