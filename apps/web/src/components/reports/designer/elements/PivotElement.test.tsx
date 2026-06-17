// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactElement } from 'react';
import type { CanvasElement } from '@ga10/shared';
import enMessages from '../../../../../messages/en.json';
import { PivotElement } from './PivotElement';

afterEach(() => cleanup());

function renderIntl(ui: ReactElement) {
  return render(<NextIntlClientProvider locale="en" messages={enMessages}>{ui}</NextIntlClientProvider>);
}

function pivotEl(props: Record<string, unknown>): CanvasElement {
  return { id: 'pv', type: 'pivot', x: 0, y: 0, w: 320, h: 160, locked: false, visible: true, props };
}

const rows = [
  { region: 'North', quarter: 'Q1', amount: 10 },
  { region: 'North', quarter: 'Q2', amount: 20 },
  { region: 'South', quarter: 'Q1', amount: 5 },
  { region: 'North', quarter: 'Q1', amount: 7 },
];

describe('PivotElement (#11)', () => {
  it('shows a configuration hint until the fields are chosen', () => {
    renderIntl(<PivotElement element={pivotEl({ datasourceId: 'ds1' })} mode="preview" mockData={{ ds1: rows }} />);
    expect(screen.getByText(/Choose row, column and value/i)).toBeInTheDocument();
  });

  it('renders a cross-tab matrix with summed cells and totals', () => {
    renderIntl(
      <PivotElement
        element={pivotEl({ datasourceId: 'ds1', rowField: 'region', colField: 'quarter', valueField: 'amount' })}
        mode="preview"
        mockData={{ ds1: rows }}
      />,
    );
    // Column headers (distinct quarters) + row headers (distinct regions).
    expect(screen.getByText('Q1')).toBeInTheDocument();
    expect(screen.getByText('Q2')).toBeInTheDocument();
    expect(screen.getByText('North')).toBeInTheDocument();
    expect(screen.getByText('South')).toBeInTheDocument();
    // North/Q1 = 10 + 7 = 17.
    expect(screen.getByText('17')).toBeInTheDocument();
    // Grand total = 42 (row + col totals are on by default).
    expect(screen.getByText('42')).toBeInTheDocument();
  });
});
