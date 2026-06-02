// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import '@testing-library/jest-dom/vitest';
import { cleanup, render, screen } from '@testing-library/react';
import type { CanvasElement } from '@ga10/shared';
import { TableElement } from './TableElement';

afterEach(() => cleanup());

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
    render(<TableElement element={tableEl({ datasourceId: 'ds1', columns, showTotals: true })}
      mode="preview" mockData={{ ds1: rows }} />);
    // 100 + 250 + 50 = 400, formatted by toLocaleString.
    expect(screen.getByText((400).toLocaleString())).toBeInTheDocument();
  });

  it('renders group header rows when groupBy is set', () => {
    render(<TableElement element={tableEl({ datasourceId: 'ds1', columns, groupBy: 'region' })}
      mode="preview" mockData={{ ds1: rows }} />);
    // "Sur" has one data row, so a group header for it means it appears twice
    // (header + cell) — proving the group header row was rendered.
    expect(screen.getAllByText('Sur').length).toBe(2);
    // "Norte" has two data rows + one header = 3 occurrences.
    expect(screen.getAllByText('Norte').length).toBe(3);
  });
});
