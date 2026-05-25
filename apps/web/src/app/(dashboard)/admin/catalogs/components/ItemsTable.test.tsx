// @vitest-environment jsdom
/**
 * `<ItemsTable>` RTL tests.
 *
 * The table renders item codes and one column per visible language; each
 * language header shows a "missing" pill counting items without a label in
 * that locale. We render two items with `visibleLanguages = ['es', 'en']`
 * where item1 has both es+en labels and item2 has only es, and assert:
 *  1. Both item codes render.
 *  2. The 'en' language header shows a missing count of 1.
 *
 * Messages are supplied inline so the test does not depend on the shared
 * `catalogs.workbench.*` namespace being populated by other work.
 */

import { describe, expect, it, vi, afterEach } from 'vitest';
import type { ReactElement, ReactNode } from 'react';
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen, within } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';

import { ItemsTable } from './ItemsTable';
import type { CatalogRow, CatalogItemRow } from './types';
import type { Locale } from '@/hooks/useCatalogTranslation';

afterEach(() => {
  cleanup();
});

// Minimal message set covering the keys the table reads, so next-intl resolves
// them deterministically regardless of the shared catalog namespace state.
const messages = {
  dashboardPages: {
    catalogs: {
      workbench: {
        code: 'Code',
        parent: 'Parent',
        all: 'All',
        addItem: 'Add item',
        addParent: 'Add parent',
        filterByParent: 'Filter by parent',
        search: 'Search',
        clearSort: 'Clear sort',
        languages: 'Languages',
        edit: 'Edit',
        duplicate: 'Duplicate',
        delete: 'Delete',
        aiFillRow: 'AI fill row',
        aiFillAll: 'AI fill all',
        aiTranslateAll: 'AI translate all',
        aiSort: 'AI sort',
        aiSuggestItems: 'AI suggest items',
        noItems: 'No items yet',
        noResults: 'No results',
        duplicateAcrossCatalogsBody: 'Also used in:',
      },
    },
  },
};

function renderTable(ui: ReactElement) {
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <NextIntlClientProvider locale="en" messages={messages}>
        {children}
      </NextIntlClientProvider>
    );
  }
  return render(ui, { wrapper: Wrapper });
}

function makeCatalog(): CatalogRow {
  return {
    id: 'cat-1',
    code: 'country',
    name: 'Country',
    nameTranslations: null,
    description: null,
    descriptionTranslations: null,
    officeId: null,
    parentCatalogId: null,
    sortOrder: 0,
    icon: 'pi-globe',
    softDelete: false,
    createdAt: null,
    _count: { items: 2 },
    dependsOn: [],
  };
}

function makeItem(over: Partial<CatalogItemRow> & Pick<CatalogItemRow, 'id' | 'code'>): CatalogItemRow {
  return {
    catalogId: 'cat-1',
    label: null,
    labelTranslations: null,
    parentItemId: null,
    sortOrder: 0,
    active: true,
    softDelete: false,
    objectField: null,
    createdAt: null,
    ...over,
  };
}

function baseProps() {
  const noop = vi.fn();
  return {
    catalog: makeCatalog(),
    items: [] as CatalogItemRow[],
    parentCatalog: null,
    parentItems: [] as CatalogItemRow[],
    visibleLanguages: ['es', 'en'] as Locale[],
    density: 'normal' as const,
    showIds: false,
    pinFirstCol: false,
    pinLastCol: true,
    search: '',
    onSearch: noop,
    parentFilter: null,
    onParentFilter: noop,
    overlap: {} as Record<string, string[]>,
    aiBusyItemId: null,
    aiBusyGlobal: false,
    aiBusySort: false,
    savingItemId: null,
    onUpdate: noop,
    onSetSortOrder: noop,
    onEdit: noop,
    onDelete: noop,
    onDuplicate: noop,
    onAddItem: noop,
    onAiFillRow: noop,
    onAiFillAll: noop,
    onAiTranslateAll: noop,
    onAiSuggest: noop,
    onAiSort: noop,
    onReorderRows: noop,
    visibleLanguageOptions: [
      { label: 'Español', value: 'es' as Locale },
      { label: 'English', value: 'en' as Locale },
    ],
    onVisibleLanguagesChange: noop,
  };
}

describe('ItemsTable', () => {
  const items: CatalogItemRow[] = [
    makeItem({
      id: 'item-1',
      code: 'es',
      labelTranslations: { es: 'España', en: 'Spain' },
    }),
    makeItem({
      id: 'item-2',
      code: 'fr',
      labelTranslations: { es: 'Francia' },
    }),
  ];

  it('renders both item codes', () => {
    renderTable(<ItemsTable {...baseProps()} items={items} />);

    expect(screen.getByText('es')).toBeInTheDocument();
    expect(screen.getByText('fr')).toBeInTheDocument();
  });

  it('shows a missing count of 1 in the English language header', () => {
    renderTable(<ItemsTable {...baseProps()} items={items} />);

    // Locate the English header by its /en code marker, then read the pill in it.
    const enCode = screen.getByText('/en');
    const header = enCode.closest('.lang-header');
    expect(header).not.toBeNull();

    const pill = within(header as HTMLElement).getByText('1');
    expect(pill).toBeInTheDocument();
    expect(pill).toHaveClass('missing-pill');
  });
});
