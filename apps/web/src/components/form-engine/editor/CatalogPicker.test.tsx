// @vitest-environment jsdom
//
// Form Engine — In-editor CatalogPicker RTL test (R4).
//
// Mocks `useCatalogs` + `useCreateCatalog` from `../hooks/useFormEngine` so the
// test runs offline. Asserts the Library tab renders one card per catalog with
// its option-count meta, that picking a card and clicking "Use this catalog"
// calls `onPick` with the catalog's `code`, that switching to the Create tab
// reveals the name + options inputs, and that an empty option list disables
// the save button.

import '@testing-library/jest-dom/vitest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ReactElement, ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider } from 'next-intl';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  type RenderResult,
} from '@testing-library/react';
import enMessages from '../../../../messages/en.json';

const useCatalogs = vi.fn();
const createMutate = vi.fn();
const useCreateCatalog = vi.fn(() => ({
  mutate: createMutate,
  isPending: false,
}));

vi.mock('../hooks/useFormEngine', () => ({
  useCatalogs: () => useCatalogs(),
  useCreateCatalog: () => useCreateCatalog(),
}));

// Import after the mocks land.
import { CatalogPicker } from './CatalogPicker';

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

const CATALOGS = [
  {
    id: 'cat_a',
    projectId: 'prj_1',
    componentId: 'cmp_1',
    uid: 'aaaaaaaa',
    name: 'Application Types',
    description: 'Allowed application types',
    title: null,
    note: null,
    options: [
      { value: 'fed', label: { en: 'Federal' } },
      { value: 'state', label: { en: 'State' } },
      { value: 'local', label: { en: 'Local' } },
    ],
    aliases: [],
    editable: true,
    createdAt: '2026-01-01',
    updatedAt: 0,
  },
  {
    id: 'cat_b',
    projectId: 'prj_1',
    componentId: 'cmp_1',
    uid: 'bbbbbbbb',
    name: 'Risk Levels',
    description: '',
    title: null,
    note: null,
    options: [{ value: 'low', label: 'Low' }],
    aliases: [],
    editable: true,
    createdAt: '2026-01-01',
    updatedAt: 0,
  },
];

describe('CatalogPicker', () => {
  it('renders catalogs from the library with names and option counts', () => {
    useCatalogs.mockReturnValue({
      data: CATALOGS,
      isLoading: false,
      isError: false,
    });
    renderRtl(
      <CatalogPicker
        open
        componentId="cmp_1"
        defaultLanguage="en"
        fieldType="select"
        onPick={vi.fn()}
        onClose={vi.fn()}
      />,
    );
    expect(
      screen.getByRole('option', { name: /Application Types/ }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('option', { name: /Risk Levels/ }),
    ).toBeInTheDocument();
    // option counts.
    expect(screen.getByText('3 options')).toBeInTheDocument();
    expect(screen.getByText('1 option')).toBeInTheDocument();
  });

  it('emits onPick with the catalog code when "Use this catalog" is clicked', () => {
    useCatalogs.mockReturnValue({
      data: CATALOGS,
      isLoading: false,
      isError: false,
    });
    const onPick = vi.fn();
    renderRtl(
      <CatalogPicker
        open
        componentId="cmp_1"
        defaultLanguage="en"
        fieldType="select"
        onPick={onPick}
        onClose={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole('option', { name: /Risk Levels/ }));
    fireEvent.click(
      screen.getByRole('button', { name: /Use this catalog/ }),
    );
    expect(onPick).toHaveBeenCalledWith({
      code: 'bbbbbbbb',
      name: 'Risk Levels',
    });
  });

  it('shows the empty state when the library is empty', () => {
    useCatalogs.mockReturnValue({ data: [], isLoading: false, isError: false });
    renderRtl(
      <CatalogPicker
        open
        componentId="cmp_1"
        defaultLanguage="en"
        fieldType="select"
        onPick={vi.fn()}
        onClose={vi.fn()}
      />,
    );
    expect(
      screen.getByText(
        'No catalogs in this project yet. Create one from the next tab.',
      ),
    ).toBeInTheDocument();
  });

  it('switches to the Create tab and renders its inputs', () => {
    useCatalogs.mockReturnValue({
      data: CATALOGS,
      isLoading: false,
      isError: false,
    });
    renderRtl(
      <CatalogPicker
        open
        componentId="cmp_1"
        defaultLanguage="en"
        fieldType="select"
        onPick={vi.fn()}
        onClose={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole('tab', { name: /Create new catalog/ }));
    expect(screen.getByLabelText('Catalog name')).toBeInTheDocument();
    expect(screen.getByLabelText('Options')).toBeInTheDocument();
    // Save button is disabled until a name is filled in.
    const save = screen.getByRole('button', { name: /Save catalog & use/ });
    expect(save).toBeDisabled();
  });
});
