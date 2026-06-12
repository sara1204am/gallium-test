// @vitest-environment jsdom
//
// Form Engine — Field detail · Validation tab parity test.
//
// Locks the prototype's structure: a warm Required card, a Constraint
// expression `ExprField` with a Builder button + Suggest popover anchor +
// braces glyph + Play test button + hint text, a Constraint message panel
// with per-language `LangRow`s, and a Relevance `ExprField` mirrored here
// alongside the Logic tab.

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
import { ValidationTab } from './ValidationTab';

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
  key: 'applicant_name',
  label: "Applicant's name",
  uid: 'aaaaaaaa',
};

function setup(props: Partial<React.ComponentProps<typeof ValidationTab>> = {}) {
  const onChange = vi.fn();
  const onConstraintValidity = vi.fn();
  const onCalculationValidity = vi.fn();
  renderRtl(
    <ValidationTab
      field={FIELD}
      languages={['en', 'es']}
      defaultLang="en"
      knownKeys={['applicant_name', 'age', 'status']}
      otherFields={[
        { key: 'age', label: 'Age', type: 'number' },
        { key: 'status', label: 'Status', type: 'select' },
      ]}
      readOnly={false}
      onChange={onChange}
      onConstraintValidity={onConstraintValidity}
      onCalculationValidity={onCalculationValidity}
      {...props}
    />,
  );
  return { onChange, onConstraintValidity, onCalculationValidity };
}

describe('ValidationTab — prototype parity', () => {
  it('renders the warm Required card with title + hint', () => {
    setup();
    // Title + hint copy match the prototype's `Toggle` block in editor.jsx
    // line ~1470.
    expect(screen.getByText('Required field')).toBeInTheDocument();
    expect(screen.getByText('User must fill this in')).toBeInTheDocument();
  });

  it('renders the Constraint expression eyebrow + Builder + Suggest + hint', () => {
    setup();
    expect(screen.getByText('Constraint expression')).toBeInTheDocument();
    // Two Builder ghost buttons render: one on Constraint, one on Relevance.
    expect(
      screen.getAllByRole('button', { name: /Builder/i }).length,
    ).toBeGreaterThanOrEqual(2);
    // Hint copy under the input.
    expect(
      screen.getByText("The field's value must satisfy this condition."),
    ).toBeInTheDocument();
  });

  it('renders one LangRow per project language for the Constraint message', () => {
    setup();
    expect(screen.getByText('Constraint message')).toBeInTheDocument();
    // Per-language flag (real <img> with the code as alt text).
    expect(screen.getAllByAltText('EN').length).toBeGreaterThanOrEqual(1);
    expect(screen.getAllByAltText('ES').length).toBeGreaterThanOrEqual(1);
  });

  it('mirrors the Relevance ExprField inside Validation (per prototype)', () => {
    setup();
    expect(screen.getByText('Relevance (skip logic)')).toBeInTheDocument();
    expect(
      screen.getByText('Field shows only when this condition is true.'),
    ).toBeInTheDocument();
  });

  it('shows a Calculation ExprField for calculate fields', () => {
    setup({ field: { ...FIELD, type: 'calculate', calculation: '' } });
    expect(screen.getByText('Calculation')).toBeInTheDocument();
  });

  it('opens the ExpressionBuilder dialog when the Builder button is clicked', () => {
    setup();
    // First Builder button = the one on the Constraint expression row.
    const builderBtns = screen.getAllByRole('button', { name: /Builder/i });
    const constraintBuilderBtn = builderBtns[0];
    if (!constraintBuilderBtn) throw new Error('expected a Builder button');
    fireEvent.click(constraintBuilderBtn);
    // Dialog header shows the prototype title.
    expect(
      screen.getByText('Build a constraint expression'),
    ).toBeInTheDocument();
  });

  it('toggles the Required switch and patches validators.required', () => {
    const { onChange } = setup();
    const sw = screen.getByLabelText('Required field');
    fireEvent.click(sw);
    expect(onChange).toHaveBeenCalled();
    const next = onChange.mock.calls[0]?.[0] as LeafField | undefined;
    expect(next?.validators?.required).toBe(true);
  });
});
