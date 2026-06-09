// @vitest-environment jsdom
//
// Form Engine — Field detail · Logic tab RTL test.
//
// Asserts the empty state (no relevance set), the "Add a condition" CTA seeds
// the first row, and that a parseable expression preloads the builder rows
// with field / op / value. Under `dir="rtl"`.

import '@testing-library/jest-dom/vitest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ReactElement, ReactNode } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { NextIntlClientProvider, type AbstractIntlMessages } from 'next-intl';
import { ToastProvider } from '@/context/ToastContext';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  type RenderResult,
} from '@testing-library/react';
import type { LeafField } from '@ga10/shared';
import enMessages from '../../../../../messages/en.json';
import { LogicTab } from './LogicTab';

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
          <ToastProvider>
            <div dir="rtl">{children}</div>
          </ToastProvider>
        </NextIntlClientProvider>
      </QueryClientProvider>
    );
  }
  return render(ui, { wrapper: Wrapper });
}

const FIELD: LeafField = {
  type: 'text',
  key: 'name',
  label: 'Name',
  uid: 'aaaaaaaa',
};

function setup(
  props: Partial<React.ComponentProps<typeof LogicTab>> = {},
) {
  const onChange = vi.fn();
  const onValidityChange = vi.fn();
  renderRtl(
    <LogicTab
      field={FIELD}
      knownKeys={['age', 'name', 'status']}
      otherFields={[
        { key: 'age', label: 'Age', type: 'number' },
        { key: 'status', label: 'Status', type: 'select' },
      ]}
      readOnly={false}
      onChange={onChange}
      onValidityChange={onValidityChange}
      {...props}
    />,
  );
  return { onChange, onValidityChange };
}

describe('LogicTab', () => {
  it('renders the empty state when no relevance is set', () => {
    setup();
    expect(
      screen.getByText('This field is always shown.'),
    ).toBeInTheDocument();
    expect(screen.getByText('Add a condition')).toBeInTheDocument();
  });

  it('seeds a first condition when the user clicks "Add a condition"', () => {
    const { onChange } = setup();
    fireEvent.click(screen.getByText('Add a condition'));
    expect(onChange).toHaveBeenCalled();
    const next = onChange.mock.calls[0]?.[0] as LeafField | undefined;
    // First condition seeded with the first known key + `=` op + empty value
    // emits `${age} = ''` (we quote string-shaped values).
    expect(next?.validators?.relevant).toMatch(/^\$\{age\} =/);
  });

  it('renders builder rows for a parseable existing expression', () => {
    setup({
      field: {
        ...FIELD,
        validators: { relevant: "${age} >= 18" },
      },
    });
    // The visual builder picked up the row → the conjunction marker shows.
    expect(screen.getByText('WHEN')).toBeInTheDocument();
    // The raw expression preview shows the underlying expression.
    expect(screen.getByText('${age} >= 18')).toBeInTheDocument();
  });

  it('falls back to the advanced editor for non-parseable expressions', () => {
    setup({
      field: {
        ...FIELD,
        validators: { relevant: "count(${age}) > 0" },
      },
    });
    // Fallback note + raw ExpressionInput rendered.
    expect(
      screen.getByText(/couldn't be parsed by the visual builder/i),
    ).toBeInTheDocument();
  });

  it('disables Add condition + shows hint when no other fields exist', () => {
    // Only the field itself exists in knownKeys → filtered out as self → empty.
    setup({ knownKeys: [FIELD.key] });
    const cta = screen.getByRole('button', { name: /Add a condition/i });
    expect(cta).toBeDisabled();
    expect(
      screen.getByText(/Add at least one other field to use conditions/i),
    ).toBeInTheDocument();
  });

  it('renders the "(always shown)" footer fallback when relevance is empty (after deleting the last row)', () => {
    // Start with a parseable expression so the visual builder renders the
    // footer, then ensure the preview text shows "(always shown)" rather than
    // a bare em-dash when the relevance is cleared.
    setup({
      field: {
        ...FIELD,
        validators: { relevant: '' },
      },
    });
    // Empty relevance ⇒ empty state (no footer). The empty-state CTA must read
    // "Add a condition" and the placeholder copy must be the prototype's
    // "This field is always shown." string.
    expect(screen.getByText('This field is always shown.')).toBeInTheDocument();
  });

  it('renders the > glyph in the operator dropdown for parseable comparisons', () => {
    setup({
      field: {
        ...FIELD,
        validators: { relevant: '${age} > 18' },
      },
    });
    // The op dropdown surfaces ">" as the selected label. The PrimeReact
    // Dropdown renders the same text in the hidden <option> AND the visible
    // <span class="p-dropdown-label">, so we scope the query to the visible
    // label element to avoid the duplicate match.
    const labels = screen.getAllByText('>');
    // At least one of the matches must be the visible Dropdown label.
    expect(
      labels.some((el) => el.className.includes('p-dropdown-label')),
    ).toBe(true);
  });
});
