// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { NextIntlClientProvider } from 'next-intl';
import type { ReactElement } from 'react';
import type { CanvasElement } from '@ga10/shared';
import enMessages from '../../../../../messages/en.json';
import { TableElement } from './TableElement';

afterEach(() => cleanup());

function renderIntl(ui: ReactElement) {
  return render(<NextIntlClientProvider locale="en" messages={enMessages}>{ui}</NextIntlClientProvider>);
}

function tableEl(props: Record<string, unknown>): CanvasElement {
  return { id: 't', type: 'table', x: 0, y: 0, w: 300, h: 200, locked: false, visible: true, props };
}

const rows = [
  { region: 'Norte', monto: 100 },
  { region: 'Sur', monto: 250 },
  { region: 'Norte', monto: 50 },
];
const columns = [
  { field: 'region', header: 'Región' },
  { field: 'monto', header: 'Monto', format: 'number' },
];

describe('TableElement (C-2)', () => {
  it('renders a REAL total (sum) for numeric columns when showTotals is set', () => {
    renderIntl(<TableElement element={tableEl({ datasourceId: 'ds1', columns, showTotals: true })}
      mode="preview" mockData={{ ds1: rows }} />);
    // 100 + 250 + 50 = 400, formatted by toLocaleString.
    expect(screen.getByText((400).toLocaleString())).toBeInTheDocument();
  });

  it('renders group header rows when groupBy is set', () => {
    renderIntl(<TableElement element={tableEl({ datasourceId: 'ds1', columns, groupBy: 'region' })}
      mode="preview" mockData={{ ds1: rows }} />);
    // "Sur" has one data row, so a group header for it means it appears twice
    // (header + cell) — proving the group header row was rendered.
    expect(screen.getAllByText('Sur').length).toBe(2);
    // "Norte" has two data rows + one header = 3 occurrences.
    expect(screen.getAllByText('Norte').length).toBe(3);
  });

  it('renders per-group subtotals (#8) with the summed value per group', () => {
    renderIntl(<TableElement element={tableEl({ datasourceId: 'ds1', columns, groupBy: 'region', subtotals: true })}
      mode="preview" mockData={{ ds1: rows }} />);
    // One "Subtotal" label per group (Norte, Sur).
    expect(screen.getAllByText('Subtotal').length).toBe(2);
    // Norte subtotal = 100 + 50 = 150.
    expect(screen.getByText((150).toLocaleString())).toBeInTheDocument();
  });

  it('does not render subtotals without groupBy (parity)', () => {
    renderIntl(<TableElement element={tableEl({ datasourceId: 'ds1', columns, subtotals: true })}
      mode="preview" mockData={{ ds1: rows }} />);
    expect(screen.queryByText('Subtotal')).not.toBeInTheDocument();
  });
});
