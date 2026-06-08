// @vitest-environment jsdom
//
// Form Engine — In-editor CatalogPicker RTL test (R4 + system catalogs).
//
// Mocks both data sources:
//   • `useCatalogs` + `useCreateCatalog` from `../hooks/useFormEngine` for the
//     project (Form-Engine) catalogs;
//   • `listCatalogs` + `listItems` from `@/lib/api/catalog` for the system
//     catalogs (the same endpoint the standalone `/admin/catalogs` workbench
//     consumes). Both run through TanStack Query.
//
// Asserts the Library tab renders BOTH groups with their headers + the right
// option count, that picking a project card writes back `uid ?? id`, that
// picking a system card writes back the catalog's DB `code`, that the new
// compact segmented control renders one row of three pills (not three filled
// primary buttons), that switching to the Create tab still works, and that an
// empty option list still disables the save button.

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
  waitFor,
  type RenderResult,
} from '@testing-library/react';
import userEvent from '@testing-library/user-event';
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

const listSystemCatalogs = vi.fn();
const listSystemCatalogItems = vi.fn();
vi.mock('@/lib/api/catalog', () => ({
  listCatalogs: () => listSystemCatalogs(),
  listItems: (id: string, opts?: unknown) => listSystemCatalogItems(id, opts),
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

const PROJECT_CATALOGS = [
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

const SYSTEM_CATALOGS = [
  {
    id: 'sys_country',
    code: 'country',
    name: 'Country',
    nameTranslations: null,
    description: 'Reference list of countries',
    descriptionTranslations: null,
    officeId: null,
    parentCatalogId: null,
    sortOrder: 0,
    icon: null,
    softDelete: false,
    createdAt: '2026-01-01',
    _count: { items: 248 },
    dependsOn: [],
  },
  {
    id: 'sys_language',
    code: 'language',
    name: 'Language',
    nameTranslations: null,
    description: null,
    descriptionTranslations: null,
    officeId: null,
    parentCatalogId: null,
    sortOrder: 1,
    icon: null,
    softDelete: false,
    createdAt: '2026-01-01',
    _count: { items: 7 },
    dependsOn: [],
  },
];

async function waitForSearchVisible() {
  // The library tab only renders the search bar once both data sources have
  // settled. TanStack Query resolves asynchronously even with a synchronous
  // mock, so wait on the search bar instead of pumping micro-tasks by hand.
  await waitFor(() =>
    expect(screen.getByLabelText('Search catalogs by name…')).toBeInTheDocument(),
  );
}

async function waitForEmptyState() {
  await waitFor(() =>
    expect(
      screen.getByText(
        'No catalogs in this project yet. Create one from the next tab.',
      ),
    ).toBeInTheDocument(),
  );
}

describe('CatalogPicker', () => {
  it('renders both project + system catalogs in grouped sections', async () => {
    useCatalogs.mockReturnValue({
      data: PROJECT_CATALOGS,
      isLoading: false,
      isError: false,
    });
    listSystemCatalogs.mockResolvedValue(SYSTEM_CATALOGS);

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
    await waitForSearchVisible();

    // Project group + cards.
    expect(screen.getByText('Project catalogs')).toBeInTheDocument();
    expect(
      screen.getByRole('option', { name: /Application Types/ }),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('option', { name: /Risk Levels/ }),
    ).toBeInTheDocument();

    // System group + cards.
    expect(screen.getByText('System catalogs')).toBeInTheDocument();
    expect(screen.getByRole('option', { name: /Country/ })).toBeInTheDocument();
    expect(screen.getByRole('option', { name: /Language/ })).toBeInTheDocument();

    // Option counts surface for both groups.
    expect(screen.getByText('3 options')).toBeInTheDocument(); // project
    expect(screen.getByText('248 options')).toBeInTheDocument(); // system
  });

  it('emits onPick with the uid for a project catalog', async () => {
    useCatalogs.mockReturnValue({
      data: PROJECT_CATALOGS,
      isLoading: false,
      isError: false,
    });
    listSystemCatalogs.mockResolvedValue([]);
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
    await waitForSearchVisible();

    fireEvent.click(screen.getByRole('option', { name: /Risk Levels/ }));
    fireEvent.click(screen.getByRole('button', { name: /Use this catalog/ }));
    expect(onPick).toHaveBeenCalledWith({
      code: 'bbbbbbbb',
      name: 'Risk Levels',
    });
  });

  it('emits onPick with the DB code for a system catalog', async () => {
    useCatalogs.mockReturnValue({
      data: [],
      isLoading: false,
      isError: false,
    });
    listSystemCatalogs.mockResolvedValue(SYSTEM_CATALOGS);
    listSystemCatalogItems.mockResolvedValue([]);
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
    await waitForSearchVisible();

    fireEvent.click(screen.getByRole('option', { name: /Language/ }));
    fireEvent.click(screen.getByRole('button', { name: /Use this catalog/ }));
    expect(onPick).toHaveBeenCalledWith({
      code: 'language',
      name: 'Language',
    });
  });

  it('search filters across both groups by name', async () => {
    useCatalogs.mockReturnValue({
      data: PROJECT_CATALOGS,
      isLoading: false,
      isError: false,
    });
    listSystemCatalogs.mockResolvedValue(SYSTEM_CATALOGS);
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
    await waitForSearchVisible();

    fireEvent.change(screen.getByLabelText('Search catalogs by name…'), {
      target: { value: 'cou' },
    });
    expect(screen.queryByText('Project catalogs')).not.toBeInTheDocument();
    expect(screen.getByText('System catalogs')).toBeInTheDocument();
    expect(screen.getByRole('option', { name: /Country/ })).toBeInTheDocument();
    expect(screen.queryByRole('option', { name: /Language/ })).not.toBeInTheDocument();
  });

  it('renders the render-type toggle as a PrimeReact SelectButton', async () => {
    useCatalogs.mockReturnValue({
      data: PROJECT_CATALOGS,
      isLoading: false,
      isError: false,
    });
    listSystemCatalogs.mockResolvedValue([]);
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
    await waitForSearchVisible();

    // PR `SelectButton` renders three `<div role="button">` items inside a
    // root with `role="group"` and our `aria-label="Live preview"`. Each
    // item carries `aria-pressed` reflecting the selected state.
    const group = screen.getByRole('group', { name: 'Live preview' });
    const pills = Array.from(
      group.querySelectorAll('[role="button"]'),
    ) as HTMLElement[];
    expect(pills).toHaveLength(3);
    const [dropdownPill, multiPill, radioPill] = pills as [
      HTMLElement,
      HTMLElement,
      HTMLElement,
    ];
    expect(dropdownPill).toHaveAttribute('aria-pressed', 'true');
    expect(dropdownPill).toHaveTextContent('Dropdown');
    expect(multiPill).toHaveTextContent('Multi');
    expect(radioPill).toHaveTextContent('Radio');

    // Switching pills updates aria-pressed.
    fireEvent.click(radioPill);
    expect(dropdownPill).toHaveAttribute('aria-pressed', 'false');
    expect(radioPill).toHaveAttribute('aria-pressed', 'true');
  });

  it('shows the empty state when neither source has rows', async () => {
    useCatalogs.mockReturnValue({
      data: [],
      isLoading: false,
      isError: false,
    });
    listSystemCatalogs.mockResolvedValue([]);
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
    await waitForEmptyState();
  });

  it('Dropdown live preview is interactive — selecting an option updates the displayed value', async () => {
    useCatalogs.mockReturnValue({
      data: PROJECT_CATALOGS,
      isLoading: false,
      isError: false,
    });
    listSystemCatalogs.mockResolvedValue([]);
    const user = userEvent.setup({ pointerEventsCheck: 0 });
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
    await waitForSearchVisible();

    // Application Types is selected by default — its options are Federal /
    // State / Local. Open the dropdown by clicking its visible root.
    const dropdownRoot = document.querySelector<HTMLElement>(
      '.fe-ed-cp-preview-dropdown',
    );
    expect(dropdownRoot).not.toBeNull();
    await user.click(dropdownRoot!);

    // PrimeReact portals the panel to <body>; find "State" inside the panel
    // (the catalog card also shows it as a chip, so scope to the open panel).
    const panel = await waitFor(() => {
      const p = document.querySelector<HTMLElement>('.p-dropdown-panel');
      if (!p) throw new Error('panel not open yet');
      return p;
    });
    const stateItem = Array.from(
      panel.querySelectorAll<HTMLElement>('.p-dropdown-item'),
    ).find((el) => el.textContent?.trim() === 'State');
    expect(stateItem).toBeDefined();
    await user.click(stateItem!);

    // The selected label surfaces inside the dropdown trigger.
    await waitFor(() =>
      expect(
        dropdownRoot!.querySelector('.p-dropdown-label')?.textContent,
      ).toContain('State'),
    );
  });

  it('MultiSelect live preview is interactive — selecting options renders chips', async () => {
    useCatalogs.mockReturnValue({
      data: PROJECT_CATALOGS,
      isLoading: false,
      isError: false,
    });
    listSystemCatalogs.mockResolvedValue([]);
    const user = userEvent.setup({ pointerEventsCheck: 0 });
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
    await waitForSearchVisible();

    // Switch the segmented preview to Multi (PR SelectButton items are
    // `<div role="button">`).
    const group = screen.getByRole('group', { name: 'Live preview' });
    const [, multiPill] = Array.from(
      group.querySelectorAll('[role="button"]'),
    ) as [HTMLElement, HTMLElement, HTMLElement];
    await user.click(multiPill);

    // Open the multiselect panel and check Federal + Local.
    const multiRoot = document.querySelector<HTMLElement>(
      '.fe-ed-cp-preview-multiselect',
    );
    expect(multiRoot).not.toBeNull();
    await user.click(multiRoot!);

    const panel = await waitFor(() => {
      const p = document.querySelector<HTMLElement>('.p-multiselect-panel');
      if (!p) throw new Error('panel not open yet');
      return p;
    });
    const items = Array.from(
      panel.querySelectorAll<HTMLElement>('.p-multiselect-item'),
    );
    const federal = items.find((el) => el.textContent?.includes('Federal'));
    const local = items.find((el) => el.textContent?.includes('Local'));
    expect(federal).toBeDefined();
    expect(local).toBeDefined();
    await user.click(federal!);
    await user.click(local!);

    // Two chips appear inside the trigger when the panel closes.
    await waitFor(() => {
      const chips = multiRoot!.querySelectorAll('.p-multiselect-token');
      expect(chips.length).toBe(2);
    });
  });

  it('"Show all options" disclosure starts collapsed, expands on click, collapses on second click', async () => {
    useCatalogs.mockReturnValue({
      data: PROJECT_CATALOGS,
      isLoading: false,
      isError: false,
    });
    listSystemCatalogs.mockResolvedValue([]);
    const user = userEvent.setup({ pointerEventsCheck: 0 });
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
    await waitForSearchVisible();

    // Collapsed by default: the toggle reads "Show all options (3)" and the
    // option-list table is absent.
    const toggle = screen.getByRole('button', {
      name: /Show all options/,
    });
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(document.querySelector('.fe-ed-cp-option-list')).toBeNull();

    // Expand — toggle flips to "Hide options" and the list renders.
    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'true');
    expect(toggle).toHaveTextContent('Hide options');
    expect(document.querySelector('.fe-ed-cp-option-list')).not.toBeNull();

    // Collapse again.
    await user.click(toggle);
    expect(toggle).toHaveAttribute('aria-expanded', 'false');
    expect(toggle).toHaveTextContent(/Show all options/);
    expect(document.querySelector('.fe-ed-cp-option-list')).toBeNull();
  });

  it('switching catalogs resets the preview state and collapses the options list', async () => {
    useCatalogs.mockReturnValue({
      data: PROJECT_CATALOGS,
      isLoading: false,
      isError: false,
    });
    listSystemCatalogs.mockResolvedValue([]);
    const user = userEvent.setup({ pointerEventsCheck: 0 });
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
    await waitForSearchVisible();

    // Pick a value in the Dropdown preview for Application Types.
    const dropdownRoot = document.querySelector<HTMLElement>(
      '.fe-ed-cp-preview-dropdown',
    )!;
    await user.click(dropdownRoot);
    const panel = await waitFor(() => {
      const p = document.querySelector<HTMLElement>('.p-dropdown-panel');
      if (!p) throw new Error('panel not open yet');
      return p;
    });
    const federalItem = Array.from(
      panel.querySelectorAll<HTMLElement>('.p-dropdown-item'),
    ).find((el) => el.textContent?.trim() === 'Federal');
    await user.click(federalItem!);
    await waitFor(() =>
      expect(
        dropdownRoot.querySelector('.p-dropdown-label')?.textContent,
      ).toContain('Federal'),
    );

    // Expand the options disclosure.
    const toggle = screen.getByRole('button', { name: /Show all options/ });
    await user.click(toggle);
    expect(
      screen.getByRole('button', { name: /Hide options/ }),
    ).toBeInTheDocument();

    // Switch to the other project catalog (Risk Levels).
    await user.click(screen.getByRole('option', { name: /Risk Levels/ }));

    // Preview state reset: Dropdown trigger reverts to its placeholder (the
    // resolved label is no longer present).
    await waitFor(() => {
      const newDropdownRoot = document.querySelector<HTMLElement>(
        '.fe-ed-cp-preview-dropdown',
      )!;
      expect(
        newDropdownRoot.querySelector('.p-dropdown-label')?.textContent,
      ).not.toContain('Federal');
    });

    // Disclosure collapsed again.
    const newToggle = screen.getByRole('button', {
      name: /Show all options/,
    });
    expect(newToggle).toHaveAttribute('aria-expanded', 'false');
  });

  it('switches to the Create tab and renders its inputs', async () => {
    useCatalogs.mockReturnValue({
      data: PROJECT_CATALOGS,
      isLoading: false,
      isError: false,
    });
    listSystemCatalogs.mockResolvedValue([]);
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
    await waitForSearchVisible();
    fireEvent.click(screen.getByRole('tab', { name: /Create new catalog/ }));
    expect(screen.getByLabelText('Catalog name')).toBeInTheDocument();
    expect(screen.getByLabelText('Options')).toBeInTheDocument();
    // Save button is disabled until a name is filled in.
    const save = screen.getByRole('button', { name: /Save catalog & use/ });
    expect(save).toBeDisabled();
  });
});
