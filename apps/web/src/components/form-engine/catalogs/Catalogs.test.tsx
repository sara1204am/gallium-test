// @vitest-environment jsdom
//
// Form Engine — Catalogs screen RTL test.
//
// Light render test: every data/mutation hook is mocked (no network), so we
// assert the list renders catalogs alphabetically with usage badges + a lock icon
// for locked catalogs, that selecting a catalog opens the option editor (UID +
// Value/Label table + the DISABLED Phase 8 "Translate all" seam under a
// multi-language project), and the empty detail prompt — all under `dir="rtl"`.
// Messages come straight from the consolidated `en.json` (the catalogs keys now
// live there).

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

// ── Hook mocks ───────────────────────────────────────────────────────────────
const useCatalogs = vi.fn();
const useWorkbenchForms = vi.fn(() => ({ data: [] }));
const useProjectOverview = vi.fn(() => ({
  data: {
    project: { activeComponentId: 'cmp_1', languages: ['en', 'fr'] },
    components: [],
  },
}));
const createMutate = vi.fn();
const updateMutate = vi.fn();
const deleteMutate = vi.fn();
const useCreateCatalog = vi.fn(() => ({ mutate: createMutate, isPending: false }));
const useUpdateCatalog = vi.fn(() => ({ mutate: updateMutate, isPending: false }));
const useDeleteCatalog = vi.fn(() => ({ mutate: deleteMutate, isPending: false }));
// AI capability gate — default OFF (Translate-all hidden) unless a test opts in.
const useFormEngineAiEnabled = vi.fn(() => false);

vi.mock('../hooks/useFormEngine', () => ({
  useCatalogs: () => useCatalogs(),
  useWorkbenchForms: () => useWorkbenchForms(),
  useProjectOverview: () => useProjectOverview(),
  useCreateCatalog: () => useCreateCatalog(),
  useUpdateCatalog: () => useUpdateCatalog(),
  useDeleteCatalog: () => useDeleteCatalog(),
  useFormEngineAiEnabled: () => useFormEngineAiEnabled(),
}));

// `next/navigation` — the screen reads `?component`.
vi.mock('next/navigation', () => ({
  useSearchParams: () => new URLSearchParams(),
}));

// Import AFTER the mocks are registered.
import { Catalogs } from './Catalogs';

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
          <div dir="rtl">{children}</div>
        </NextIntlClientProvider>
      </QueryClientProvider>
    );
  }
  return render(ui, { wrapper: Wrapper });
}

function makeCatalog(overrides: Record<string, unknown> = {}) {
  return {
    id: 'cat_1',
    projectId: 'prj_1',
    componentId: 'cmp_1',
    name: 'countries',
    description: '',
    uid: 'abcd1234',
    options: [{ value: 'us', label: { en: 'United States', fr: 'États-Unis' } }],
    aliases: [],
    editable: true,
    title: 'Countries',
    note: null,
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: 0,
    ...overrides,
  };
}

describe('Catalogs', () => {
  it('renders the catalog list alphabetically with a lock icon for locked catalogs, under RTL', () => {
    useCatalogs.mockReturnValue({
      data: [
        makeCatalog(),
        makeCatalog({
          id: 'cat_2',
          name: 'blood_type',
          uid: '00112233',
          editable: false,
          title: 'Blood type',
          options: [],
        }),
      ],
      isLoading: false,
      isError: false,
    });

    const { container } = renderRtl(<Catalogs />);

    // Both catalogs render, sorted alphabetically (blood_type before countries).
    const rows = container.querySelectorAll('.fe-cat-row');
    expect(rows).toHaveLength(2);
    expect(rows[0]).toHaveTextContent('blood_type');
    expect(rows[1]).toHaveTextContent('countries');

    // The locked catalog shows a lock icon (aria-label).
    expect(screen.getByLabelText('Locked catalog')).toBeInTheDocument();

    // RTL: rendered inside a dir="rtl" subtree.
    expect(container.querySelector('[dir="rtl"]')).toBeInTheDocument();
  });

  it('opens the option editor on select, showing the UID + option table; Translate-all is hidden when AI is off', () => {
    useCatalogs.mockReturnValue({
      data: [makeCatalog()],
      isLoading: false,
      isError: false,
    });

    renderRtl(<Catalogs />);

    // Select the catalog row.
    fireEvent.click(screen.getByRole('button', { name: /countries/i }));

    // UID surfaces in the toolbar.
    expect(screen.getByText('abcd1234')).toBeInTheDocument();

    // The option's Value + per-language Label inputs are present.
    expect(screen.getByDisplayValue('us')).toBeInTheDocument();
    expect(screen.getByDisplayValue('United States')).toBeInTheDocument();
    expect(screen.getByDisplayValue('États-Unis')).toBeInTheDocument();

    // AI capability OFF (default mock) → the Translate-all button is not rendered.
    expect(screen.queryByRole('button', { name: /Translate all/i })).not.toBeInTheDocument();
  });

  it('shows the Translate-all button (enabled) when the AI capability is on', () => {
    useCatalogs.mockReturnValue({
      data: [makeCatalog()],
      isLoading: false,
      isError: false,
    });
    useFormEngineAiEnabled.mockReturnValue(true);

    renderRtl(<Catalogs />);
    fireEvent.click(screen.getByRole('button', { name: /countries/i }));

    // Multi-language project (en+fr) + AI on → the wired Translate-all button.
    const translateBtn = screen.getByRole('button', { name: /Translate all/i });
    expect(translateBtn).toBeEnabled();
  });

  it('shows the empty detail prompt when nothing is selected', () => {
    useCatalogs.mockReturnValue({
      data: [makeCatalog()],
      isLoading: false,
      isError: false,
    });

    renderRtl(<Catalogs />);
    expect(
      screen.getByText('Select a catalog from the list.'),
    ).toBeInTheDocument();
  });

  it('opens the create dialog from the "+ New catalog" button', () => {
    useCatalogs.mockReturnValue({ data: [], isLoading: false, isError: false });

    renderRtl(<Catalogs />);

    fireEvent.click(screen.getByRole('button', { name: /New catalog/i }));

    // The dialog renders with its name field (a PrimeReact Dialog is a modal).
    const dialog = screen.getByRole('dialog');
    expect(within(dialog).getByLabelText(/Catalog name/i)).toBeInTheDocument();
  });
});
