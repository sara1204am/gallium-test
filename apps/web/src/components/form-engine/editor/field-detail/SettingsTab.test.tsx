// @vitest-environment jsdom
//
// Form Engine — Field detail · Settings tab RTL test.
//
// Asserts the Settings tab renders the per-type controls table for the active
// field type (text fields surface placeholder / minLength / maxLength /
// pattern / trim / transform), shows the type-specific banner, and that
// toggling the shared Hidden switch patches the field. Under `dir="rtl"`.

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
import { SettingsTab } from './SettingsTab';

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

const TEXT_FIELD: LeafField = {
  type: 'text',
  key: 'name',
  label: 'Name',
  uid: 'aaaaaaaa',
};

function setup(props: Partial<React.ComponentProps<typeof SettingsTab>> = {}) {
  const onChange = vi.fn();
  renderRtl(
    <SettingsTab
      field={TEXT_FIELD}
      readOnly={false}
      onChange={onChange}
      {...props}
    />,
  );
  return { onChange };
}

describe('SettingsTab', () => {
  it('renders the per-type controls for `text` fields', () => {
    setup();
    expect(screen.getByText('Placeholder')).toBeInTheDocument();
    expect(screen.getByText('Min length')).toBeInTheDocument();
    expect(screen.getByText('Max length')).toBeInTheDocument();
    expect(screen.getByText('Regex pattern')).toBeInTheDocument();
    expect(screen.getByText('Trim whitespace')).toBeInTheDocument();
  });

  it('shows the type-specific banner', () => {
    setup();
    // Banner text contains "Short text" (the friendly type label).
    const banner = screen.getByText(/Settings below are specific to/);
    expect(banner).toBeInTheDocument();
    expect(banner.textContent).toMatch(/Short text/);
  });

  it('toggles the Hidden switch via onChange', () => {
    const { onChange } = setup();
    const hiddenToggle = screen.getByLabelText('Hidden field');
    fireEvent.click(hiddenToggle);
    expect(onChange).toHaveBeenCalled();
    const next = onChange.mock.calls[0]?.[0] as LeafField | undefined;
    expect(next?.hidden).toBe(true);
  });

  it('persists a placeholder value into LeafField.settings', () => {
    const { onChange } = setup();
    const placeholderInput = screen.getByLabelText('Placeholder');
    fireEvent.change(placeholderInput, { target: { value: 'Maria' } });
    expect(onChange).toHaveBeenCalled();
    const next = onChange.mock.calls[0]?.[0] as LeafField | undefined;
    expect(next?.settings).toEqual({ placeholder: 'Maria' });
  });

  it('renders the per-type controls for `message` fields (format + tone + showIcon + collapsible)', () => {
    setup({
      field: {
        type: 'message',
        key: 'm1',
        label: 'Note',
        uid: 'bbbbbbbb',
      } satisfies LeafField,
    });
    expect(screen.getByText('Format')).toBeInTheDocument();
    expect(screen.getByText('Visual tone')).toBeInTheDocument();
    expect(screen.getByText('Show tone icon')).toBeInTheDocument();
    expect(screen.getByText('Collapsible')).toBeInTheDocument();
    expect(screen.getByText('Body content')).toBeInTheDocument();
  });

  it('renders the per-type controls for `editor` fields (toolbar chips)', () => {
    setup({
      field: {
        type: 'editor',
        key: 'rt',
        label: 'Notes',
        uid: 'cccccccc',
      } satisfies LeafField,
    });
    expect(screen.getByText('Toolbar buttons')).toBeInTheDocument();
    expect(screen.getByText('Bold')).toBeInTheDocument();
    expect(screen.getByText('Italic')).toBeInTheDocument();
    expect(screen.getByText('Allow HTML paste')).toBeInTheDocument();
  });
});
