// @vitest-environment jsdom
//
// Form Engine — Dashboard screen RTL test.
//
// Light render test: the project-overview / templates / workbench-forms /
// publish / create-component / seed-template hooks are mocked (no network), so we
// assert the four prototype-faithful blocks render the real data and the action
// wiring, including under `dir="rtl"`. Messages come straight from the
// consolidated `en.json` (the dashboard keys live there).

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
import { ToastProvider } from '@/context/ToastContext';
import enMessages from '../../../../messages/en.json';

// ── Hook mocks ─────────────────────────────────────────────────────────────
const publishMutate = vi.fn();
const createMutate = vi.fn();
const seedMutate = vi.fn();
const useProjectOverview = vi.fn();
const useTemplates = vi.fn();
const useWorkbenchForms = vi.fn();
const usePublishPackage = vi.fn(() => ({ mutate: publishMutate, isPending: false }));
const useCreateComponent = vi.fn(() => ({ mutate: createMutate, isPending: false }));
const useSeedFromTemplate = vi.fn(() => ({ mutate: seedMutate, isPending: false }));

vi.mock('../hooks/useFormEngine', () => ({
  useProjectOverview: () => useProjectOverview(),
  useTemplates: () => useTemplates(),
  useWorkbenchForms: () => useWorkbenchForms(),
  usePublishPackage: () => usePublishPackage(),
  useCreateComponent: () => useCreateComponent(),
  useSeedFromTemplate: () => useSeedFromTemplate(),
}));

// next/navigation router (used by TemplatesSection on pick).
const push = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push }),
}));

// Import AFTER the mocks are registered.
import { Dashboard } from './Dashboard';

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

const PROJECT = {
  id: 'prj_1',
  name: 'Gallium Forms',
  code: 'gallium',
  description: '',
  languages: ['en', 'es'],
  defaultLanguage: 'en',
  activeComponentId: 'cmp_1',
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: 0,
};

const COMPONENT = {
  id: 'cmp_1',
  projectId: 'prj_1',
  name: 'General',
  description: 'Default component bundled with the seed project.',
  icon: '',
  color: '',
  commonFields: [],
  active: true,
  createdAt: '2026-01-01T00:00:00.000Z',
  updatedAt: 0,
};

const TEMPLATE = {
  id: 'tpl_1',
  name: 'General Information',
  slug: 'general-information',
  description: 'Basic personal information collection.',
  category: { id: 'cat_1', name: 'Basics', slug: 'basics' },
  fieldCount: 9,
};

const FORMS = [
  // Two data-collection forms in the General component; one is "ready" (active).
  { id: 'f1', componentId: 'cmp_1', role: 'data-collection', status: 'ready' },
  { id: 'f2', componentId: 'cmp_1', role: 'data-collection', status: 'analyzed' },
  // A master common-fields form — excluded from per-component form counts.
  { id: 'f3', componentId: 'cmp_1', role: 'common-fields', status: 'ready' },
];

function primeOverview() {
  useProjectOverview.mockReturnValue({
    data: { project: PROJECT, components: [COMPONENT] },
    isLoading: false,
    isError: false,
  });
  useTemplates.mockReturnValue({ data: [TEMPLATE] });
  useWorkbenchForms.mockReturnValue({ data: FORMS });
}

describe('Dashboard', () => {
  it('renders the project card, components, templates, and publish card under RTL', () => {
    primeOverview();

    const { container } = renderRtl(<Dashboard />);

    // Block A — project card: name, mono code Pill, Singleton Pill, languages.
    expect(screen.getByText('Gallium Forms')).toBeInTheDocument();
    expect(screen.getByText('gallium')).toBeInTheDocument();
    expect(screen.getByText('Singleton')).toBeInTheDocument();
    // Languages are real <img> flag SVGs, not emojis: assert by the alt text.
    expect(screen.getByAltText('EN')).toBeInTheDocument();
    expect(screen.getByAltText('ES')).toBeInTheDocument();
    // Active-forms stat = forms in ready/approved status (1 of the 3).
    expect(screen.getByText('Active forms')).toBeInTheDocument();
    expect(screen.getByText('1')).toBeInTheDocument();

    // Block B — a component card → workbench, Active pill + meta (2 forms).
    expect(screen.getByText('General')).toBeInTheDocument();
    expect(screen.getByText('Active')).toBeInTheDocument();
    expect(screen.getByText(/2 forms · 0 common fields/)).toBeInTheDocument();
    const link = screen.getByRole('link', { name: /General/i });
    expect(link).toHaveAttribute(
      'href',
      '/admin/form-engine/workbench?component=cmp_1',
    );
    // "New component" action.
    expect(
      screen.getByRole('button', { name: /New component/i }),
    ).toBeInTheDocument();

    // Block C — template gallery.
    expect(screen.getByText('Start from a template')).toBeInTheDocument();
    expect(screen.getByText('General Information')).toBeInTheDocument();

    // Block D — publish button (in-page card).
    expect(
      screen.getByRole('button', { name: /Publish to runtime/i }),
    ).toBeInTheDocument();

    // RTL: the screen renders inside a dir="rtl" subtree.
    expect(container.querySelector('[dir="rtl"]')).toBeInTheDocument();
  });

  it('calls the publish mutation when the publish button is clicked', () => {
    primeOverview();
    renderRtl(<Dashboard />);
    fireEvent.click(
      screen.getByRole('button', { name: /Publish to runtime/i }),
    );
    expect(publishMutate).toHaveBeenCalledTimes(1);
  });

  it('seeds a form from a template when a template card is picked', () => {
    primeOverview();
    renderRtl(<Dashboard />);
    fireEvent.click(screen.getByText('General Information'));
    expect(seedMutate).toHaveBeenCalledTimes(1);
    expect(seedMutate).toHaveBeenCalledWith(
      { templateId: 'tpl_1' },
      expect.anything(),
    );
  });

  it('opens the new-component dialog from the section header', () => {
    primeOverview();
    renderRtl(<Dashboard />);
    fireEvent.click(screen.getByRole('button', { name: /New component/i }));
    // The dialog exposes a Name field once open.
    expect(screen.getByText('Name')).toBeInTheDocument();
  });

  it('shows a loading state while the overview is fetching', () => {
    useProjectOverview.mockReturnValue({
      data: undefined,
      isLoading: true,
      isError: false,
    });
    useTemplates.mockReturnValue({ data: [] });
    useWorkbenchForms.mockReturnValue({ data: [] });
    renderRtl(<Dashboard />);
    expect(screen.getByRole('status')).toBeInTheDocument();
  });

  it('shows an error state when the overview fails', () => {
    useProjectOverview.mockReturnValue({
      data: undefined,
      isLoading: false,
      isError: true,
    });
    useTemplates.mockReturnValue({ data: [] });
    useWorkbenchForms.mockReturnValue({ data: [] });
    renderRtl(<Dashboard />);
    expect(screen.getByRole('alert')).toBeInTheDocument();
  });
});
