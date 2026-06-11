// @vitest-environment jsdom
//
// Form Engine — Field detail · Basics tab RTL test.
//
// Asserts the Basics tab renders the field-type dropdown, the field-key input
// (locked + padlock + hint when referenced by saved submissions), one label
// input per project language (via the inline I18nLabelEditor), the Auto-
// translate toggle, the catalog binding for choice types only, and that
// editing the key calls back the patched field. Under `dir="rtl"`.

import '@testing-library/jest-dom/vitest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ReactElement, ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider, type AbstractIntlMessages } from 'next-intl';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  type RenderResult,
} from '@testing-library/react';
import type { LeafField } from '@ga10/shared';
import enMessages from '../../../../../messages/en.json';
import { BasicsTab } from './BasicsTab';

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function renderRtl(ui: ReactElement): RenderResult {
  const queryClient = new QueryClient({
    defaultOptions: {
      queries: { retry: false },
      mutations: { retry: false },
    },
  });
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <QueryClientProvider client={queryClient}>
        <NextIntlClientProvider
          locale="ar"
          messages={enMessages as AbstractIntlMessages}
        >
          <div dir="rtl">{children}</div>
        </NextIntlClientProvider>
      </QueryClientProvider>
    );
  }
  return render(ui, { wrapper: Wrapper });
}

const FIELD: LeafField = {
  type: 'text',
  key: 'applicant_name',
  label: 'Applicant name',
  uid: 'aaaaaaaa',
};

function setup(props: Partial<React.ComponentProps<typeof BasicsTab>> = {}) {
  const onChange = vi.fn();
  renderRtl(
    <BasicsTab
      field={FIELD}
      languages={['en', 'es']}
      defaultLang="en"
      columns={[]}
      catalogs={[{ code: 'cat_app', name: 'Application Types' }]}
      keyLocked={false}
      readOnly={false}
      onChange={onChange}
      {...props}
    />,
  );
  return { onChange };
}

describe('BasicsTab', () => {
  it('renders the key, type, and one label input per language', () => {
    setup();
    const key = screen.getByLabelText('Field key') as HTMLInputElement;
    expect(key.value).toBe('applicant_name');
    expect(screen.getByText('Field type')).toBeInTheDocument();
    // One label input per project language (rendered as <img> flag SVGs;
    // the code is the alt attribute).
    expect(screen.getByAltText('EN')).toBeInTheDocument();
    expect(screen.getByAltText('ES')).toBeInTheDocument();
    // Auto-translate toggle is present in the Basics tab.
    expect(screen.getByLabelText('Auto-translate')).toBeInTheDocument();
  });

  it('locks the key + shows the hint when referenced by submissions', () => {
    setup({ keyLocked: true });
    expect(screen.getByLabelText('Field key')).toBeDisabled();
    expect(
      screen.getByText('Locked: this key is referenced by saved submissions.'),
    ).toBeInTheDocument();
  });

  it('patches the key on edit', () => {
    const { onChange } = setup();
    fireEvent.change(screen.getByLabelText('Field key'), {
      target: { value: 'full_name' },
    });
    expect(onChange).toHaveBeenCalledWith(
      expect.objectContaining({ key: 'full_name' }),
    );
  });

  it('hides catalog binding for non-choice types and shows it for choice types', () => {
    setup();
    expect(screen.queryByText('Catalog binding')).not.toBeInTheDocument();
    cleanup();
    setup({ field: { ...FIELD, type: 'select' } });
    expect(screen.getByText('Catalog binding')).toBeInTheDocument();
  });

  it('opens the in-editor CatalogPicker when wired', () => {
    const onOpen = vi.fn();
    const { onChange } = setup({
      field: { ...FIELD, type: 'select' },
      onOpenCatalogPicker: onOpen,
    });
    // No binding yet → renders the "Choose catalog…" CTA button.
    const cta = screen.getByText('Choose catalog…');
    fireEvent.click(cta);
    expect(onOpen).toHaveBeenCalled();
    expect(onChange).not.toHaveBeenCalled();
  });

  it('shows a binding chip with Clear when a catalog is bound', () => {
    const { onChange } = setup({
      field: { ...FIELD, type: 'select', catalogCode: 'cat_app' },
      onOpenCatalogPicker: vi.fn(),
    });
    expect(screen.getByText('Application Types')).toBeInTheDocument();
    fireEvent.click(screen.getByLabelText('Clear catalog binding'));
    expect(onChange).toHaveBeenCalled();
    const next = onChange.mock.calls[0]?.[0] as LeafField | undefined;
    expect(next).toBeDefined();
    expect(next).not.toHaveProperty('catalogCode');
  });
});
