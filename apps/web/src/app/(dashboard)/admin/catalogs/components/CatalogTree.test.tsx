// @vitest-environment jsdom
/**
 * CatalogTree — basic render tests.
 * Strategy: mock next-intl with a flat messages map and PrimeReact Tree
 * renders in jsdom; asserting label text is present is sufficient.
 */

import { describe, expect, it, vi } from 'vitest';
import type { ReactNode } from 'react';
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach } from 'vitest';
import { NextIntlClientProvider } from 'next-intl';

import type { CatalogRow } from './types';
import { CatalogTree } from './CatalogTree';

afterEach(() => {
  cleanup();
});

// Minimal dashboardPages messages covering the keys used by CatalogTree.
const messages = {
  dashboardPages: {
    catalogs: {
      workbench: {
        appTitle: 'Catalogs',
        newRootCatalog: 'New root catalog',
        addChildCatalog: 'Add child catalog',
        edit: 'Edit',
        delete: 'Delete',
        rootCatalog: 'Root catalog',
        cancel: 'Cancel',
        create: 'Create',
        save: 'Save',
        name: 'Name',
        code: 'Code',
        description: 'Description',
        parentCatalog: 'Parent catalog',
        icon: 'Icon',
        requiredValue: 'Required',
        catalogDetails: 'Catalog details',
      },
    },
  },
};

function Wrapper({ children }: { children: ReactNode }) {
  return (
    <NextIntlClientProvider locale="en" messages={messages}>
      {children}
    </NextIntlClientProvider>
  );
}

const noop = vi.fn();

const parentCatalog: CatalogRow = {
  id: 'p',
  code: 'parent-cat',
  name: 'Parent Catalog',
  nameTranslations: null,
  description: null,
  descriptionTranslations: null,
  officeId: null,
  parentCatalogId: null,
  sortOrder: 0,
  icon: null,
  softDelete: false,
  createdAt: null,
  _count: { items: 3 },
  dependsOn: [],
};

const childCatalog: CatalogRow = {
  id: 'c',
  code: 'child-cat',
  name: 'Child Catalog',
  nameTranslations: null,
  description: null,
  descriptionTranslations: null,
  officeId: null,
  parentCatalogId: 'p',
  sortOrder: 10,
  icon: null,
  softDelete: false,
  createdAt: null,
  _count: { items: 5 },
  dependsOn: [],
};

describe('CatalogTree', () => {
  it('renders both catalog names', () => {
    render(
      <CatalogTree
        catalogs={[parentCatalog, childCatalog]}
        selectedCatalogId={null}
        onSelect={noop}
        onAddRoot={noop}
        onAddChild={noop}
        onEdit={noop}
        onDelete={noop}
        onReorder={noop}
      />,
      { wrapper: Wrapper },
    );

    expect(screen.getByText('Parent Catalog')).toBeInTheDocument();
    expect(screen.getByText('Child Catalog')).toBeInTheDocument();
  });

  it('renders the sidebar header', () => {
    render(
      <CatalogTree
        catalogs={[parentCatalog, childCatalog]}
        selectedCatalogId={null}
        onSelect={noop}
        onAddRoot={noop}
        onAddChild={noop}
        onEdit={noop}
        onDelete={noop}
        onReorder={noop}
      />,
      { wrapper: Wrapper },
    );

    expect(screen.getByText('Catalogs')).toBeInTheDocument();
    expect(screen.getByText('New root catalog')).toBeInTheDocument();
  });

  it('renders the footer when provided', () => {
    render(
      <CatalogTree
        catalogs={[]}
        selectedCatalogId={null}
        onSelect={noop}
        onAddRoot={noop}
        onAddChild={noop}
        onEdit={noop}
        onDelete={noop}
        onReorder={noop}
        footer={<span>Footer content</span>}
      />,
      { wrapper: Wrapper },
    );

    expect(screen.getByText('Footer content')).toBeInTheDocument();
  });
});
