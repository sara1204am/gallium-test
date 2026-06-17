import { describe, it, expect } from 'vitest';
import type { CanvasElement, CanvasState } from '@ga10/shared';
import { generatePdfBuffer } from './frontend-engine';

function el(p: Partial<CanvasElement>): CanvasElement {
  return { id: 'e', type: 'text', x: 0, y: 0, w: 120, h: 30, locked: false, visible: true, props: {}, ...p };
}

function canvas(elements: CanvasElement[]): CanvasState {
  return {
    schemaVersion: 1,
    pages: [{ id: 'p1', size: 'A4', orientation: 'portrait', margins: { top: 20, right: 20, bottom: 20, left: 20 }, elements }],
    selectedPageId: 'p1',
    selectedElementIds: [],
  };
}

const data = { ds1: [{ nombre: 'Ada', code: 'BC-123', activo: 'true' }] };

describe('frontend-engine — C-1 element parity (smoke)', () => {
  it('renders all C-1 element types to a non-empty PDF without throwing', async () => {
    const c = canvas([
      el({ id: 'txt', type: 'text', props: { datasourceId: 'ds1', text: 'Hola {{nombre}}' } }),
      el({ id: 'bc', type: 'barcode', props: { datasourceId: 'ds1', value: '{{code}}' } }),
      el({ id: 'pn', type: 'page-number', props: { prefix: 'Pág. ', format: 'n/total' } }),
      el({ id: 'sig', type: 'signature', props: { signerName: '{{nombre}}', label: 'Firmado por' } }),
      el({ id: 'qr', type: 'qr', props: { datasourceId: 'ds1', value: 'https://x/{{code}}' } }),
      el({
        id: 'cond', type: 'conditional', conditionalExpr: '{{activo}} === true',
        props: { datasourceId: 'ds1', children: [el({ id: 'cc', type: 'text', props: { text: 'visible' } })] },
      }),
    ]);

    const buf = await generatePdfBuffer(c, data);
    expect(Buffer.isBuffer(buf)).toBe(true);
    expect(buf.length).toBeGreaterThan(0);
    // PDF magic bytes.
    expect(buf.subarray(0, 4).toString('latin1')).toBe('%PDF');
  });

  it('renders a table with groupBy + showTotals to a valid PDF (C-2)', async () => {
    const c = canvas([
      el({
        id: 'tbl', type: 'table', w: 300, h: 150,
        props: {
          datasourceId: 'ds1',
          groupBy: 'region',
          showTotals: true,
          columns: [
            { field: 'region', header: 'Región' },
            { field: 'monto', header: 'Monto', format: 'number' },
          ],
        },
      }),
    ]);
    const buf = await generatePdfBuffer(c, { ds1: [
      { region: 'Norte', monto: 100 },
      { region: 'Sur', monto: 250 },
    ] });
    expect(buf.subarray(0, 4).toString('latin1')).toBe('%PDF');
  });

  it('renders a conditional whose expression is false (children excluded) without throwing', async () => {
    const c = canvas([
      el({
        id: 'cond', type: 'conditional', conditionalExpr: '{{activo}} === true',
        props: { datasourceId: 'ds1', children: [el({ id: 'cc', type: 'text', props: { text: 'hidden' } })] },
      }),
    ]);
    const buf = await generatePdfBuffer(c, { ds1: [{ activo: 'false' }] });
    expect(buf.subarray(0, 4).toString('latin1')).toBe('%PDF');
  });
});
