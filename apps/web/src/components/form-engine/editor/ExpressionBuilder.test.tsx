// @vitest-environment jsdom
//
// Form Engine — ExpressionBuilder dialog test.
//
// Confirms the dialog parses a simple AND-joined expression into rows,
// renders the visual builder, lets the user add a condition, and emits the
// compiled expression on Apply.

import '@testing-library/jest-dom/vitest';
import { afterEach, describe, expect, it, vi } from 'vitest';
import type { ReactElement, ReactNode } from 'react';
import { NextIntlClientProvider, type AbstractIntlMessages } from 'next-intl';
import {
  cleanup,
  fireEvent,
  render,
  screen,
  type RenderResult,
} from '@testing-library/react';
import enMessages from '../../../../messages/en.json';
import { ExpressionBuilder } from './ExpressionBuilder';

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

function renderLtr(ui: ReactElement): RenderResult {
  function Wrapper({ children }: { children: ReactNode }) {
    return (
      <NextIntlClientProvider
        locale="en"
        messages={enMessages as AbstractIntlMessages}
      >
        {children}
      </NextIntlClientProvider>
    );
  }
  return render(ui, { wrapper: Wrapper });
}

describe('ExpressionBuilder', () => {
  it('opens with a parseable expression and renders the visual builder', () => {
    const onApply = vi.fn();
    renderLtr(
      <ExpressionBuilder
        open
        onClose={vi.fn()}
        initial={"${age} >= 18"}
        knownKeys={['age', 'state']}
        kind="constraint"
        onApply={onApply}
      />,
    );
    // Dialog title.
    expect(
      screen.getByText('Build a constraint expression'),
    ).toBeInTheDocument();
    // Visual builder picked up the row.
    expect(screen.getByText('WHEN')).toBeInTheDocument();
    // Compiled preview at the bottom.
    expect(screen.getByText('${age} >= 18')).toBeInTheDocument();
  });

  it('falls back to raw mode for non-parseable expressions', () => {
    renderLtr(
      <ExpressionBuilder
        open
        onClose={vi.fn()}
        initial={"count(${age}) > 0"}
        knownKeys={['age']}
        kind="relevant"
        onApply={vi.fn()}
      />,
    );
    expect(screen.getByText('Raw expression')).toBeInTheDocument();
  });

  it('applies the compiled expression and closes', () => {
    const onApply = vi.fn();
    const onClose = vi.fn();
    renderLtr(
      <ExpressionBuilder
        open
        onClose={onClose}
        initial={"${age} >= 18"}
        knownKeys={['age']}
        kind="constraint"
        onApply={onApply}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /^Apply$/ }));
    expect(onApply).toHaveBeenCalledWith('${age} >= 18');
    expect(onClose).toHaveBeenCalled();
  });

  it('runs the Test action and surfaces "Parses cleanly" for valid refs', () => {
    renderLtr(
      <ExpressionBuilder
        open
        onClose={vi.fn()}
        initial={"${age} >= 18"}
        knownKeys={['age']}
        kind="constraint"
        onApply={vi.fn()}
      />,
    );
    fireEvent.click(screen.getByRole('button', { name: /^Test$/ }));
    // The "ok" summary uses the ICU "Parses cleanly" copy.
    expect(screen.getByText(/Parses cleanly/i)).toBeInTheDocument();
  });
});
