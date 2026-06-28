// Tests for the worker-local DOCX report renderer (report-docx-renderer.ts).
//
// renderCanvasDocx is a pure function over the @ga10/shared CanvasState types +
// the real `docx` package — no DB / network except image fetch (mocked). We
// exercise every element branch (text, number, table, image, page-number,
// shape, conditional) plus the placeholder branches and assert a non-empty
// DOCX buffer comes back.
import { describe, expect, it, vi, beforeEach } from 'vitest';
import type { CanvasElement, CanvasPage, CanvasState } from '@ga10/shared';
import { renderCanvasDocx } from './report-docx-renderer';

let elId = 0;
function el(type: string, over: Partial<CanvasElement> = {}): CanvasElement {
  return {
    id: `el-${elId++}`,
    type: type as CanvasElement['type'],
    x: 0,
    y: 0,
    w: 100,
    h: 40,
    locked: false,
    visible: true,
    props: {},
    ...over,
  };
}

function page(elements: CanvasElement[], over: Partial<CanvasPage> = {}): CanvasPage {
  return {
    id: `pg-${elId++}`,
    size: 'A4',
    orientation: 'portrait',
    margins: { top: 10, right: 10, bottom: 10, left: 10 },
    elements,
    ...over,
  };
}

function canvas(pages: CanvasPage[]): CanvasState {
  return {
    schemaVersion: 1,
    pages,
    selectedPageId: null,
    selectedElementIds: [],
  };
}

describe('renderCanvasDocx', () => {
  beforeEach(() => {
    elId = 0;
    vi.restoreAllMocks();
  });

  it('renders an empty canvas to a non-empty DOCX buffer', async () => {
    const buf = await renderCanvasDocx(canvas([]));
    expect(Buffer.isBuffer(buf)).toBe(true);
    expect(buf.length).toBeGreaterThan(0);
  });

  it('renders a text element with interpolation, binding and conditional color', async () => {
    const bound = el('text', {
      binding: 'persona.nombre',
      props: {
        datasourceId: 'ds1',
        colorRules: [{ op: 'eq', value: 'Ada', color: '#ff0000', target: 'background' }],
      },
      style: { textAlign: 'center', fontWeight: 'bold', fontStyle: 'italic', fontSize: 12, color: '#123456' },
    });
    const interp = el('text', { props: { text: 'Hello {{persona.nombre}} {{missing}}' } });
    const buf = await renderCanvasDocx(canvas([page([bound, interp])]), {
      ds1: [{ persona: { nombre: 'Ada' } }],
    });
    expect(buf.length).toBeGreaterThan(0);
  });

  it('renders a number element (formatted) and skips an empty-format number', async () => {
    const num = el('number', {
      binding: 'amount',
      props: { datasourceId: 'ds', decimals: 2, thousandsSeparator: true, prefix: '$', suffix: '!', showSign: true },
      style: { fontWeight: 'bold', fontSize: 10 },
    });
    const emptyNum = el('number', { props: { value: '' } });
    const buf = await renderCanvasDocx(canvas([page([num, emptyNum])]), { ds: [{ amount: 1234.5 }] });
    expect(buf.length).toBeGreaterThan(0);
  });

  it('renders a table from a datasource with header, columns and conditional formatting', async () => {
    const table = el('table', {
      props: {
        datasourceId: 'rows',
        showHeader: true,
        columns: [
          'name',
          { field: 'score', header: 'Score', conditionalFormat: { type: 'color-scale', min: 0, max: 100 } },
          { field: 'hidden', visible: false },
        ],
      },
    });
    const buf = await renderCanvasDocx(canvas([page([table])]), {
      rows: [
        { name: 'A', score: 10, hidden: 'x' },
        { name: 'B', score: 90, hidden: 'y' },
      ],
    });
    expect(buf.length).toBeGreaterThan(0);
  });

  it('renders a table from inline rows without a header, and skips a column-less table', async () => {
    const noHeader = el('table', {
      props: { showHeader: false, rows: [{ a: 1 }], columns: ['a'] },
    });
    const noCols = el('table', { props: { rows: [{ a: 1 }], columns: [] } });
    const buf = await renderCanvasDocx(canvas([page([noHeader, noCols])]));
    expect(buf.length).toBeGreaterThan(0);
  });

  it('renders an image element (fetches the buffer) and skips an empty url', async () => {
    const png = new Uint8Array([0x89, 0x50, 0x4e, 0x47]);
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(png, { status: 200 }) as unknown as Response,
    );
    const img = el('image', { props: { url: 'https://x/pic.jpg' }, w: 50, h: 50 });
    const emptyImg = el('image', { props: { src: '' } });
    const buf = await renderCanvasDocx(canvas([page([img, emptyImg])]));
    expect(globalThis.fetch).toHaveBeenCalledWith('https://x/pic.jpg');
    expect(buf.length).toBeGreaterThan(0);
  });

  it('throws when the image fetch fails', async () => {
    vi.spyOn(globalThis, 'fetch').mockResolvedValue(
      new Response(null, { status: 404 }) as unknown as Response,
    );
    const img = el('image', { props: { url: 'https://x/missing.png' } });
    await expect(renderCanvasDocx(canvas([page([img])]))).rejects.toThrow(/failed to fetch image/);
  });

  it('renders page-number, shape (with and without border) and a nested conditional', async () => {
    const pn = el('page-number', { style: { textAlign: 'right' } });
    const shapeBorder = el('shape', {
      style: { borderWidth: 2, borderColor: '#00ff00', backgroundColor: '#eeeeee' },
    });
    const shapeNoBorder = el('shape', { style: { backgroundColor: '#ffffff' } });
    const cond = el('conditional', {
      props: { children: [el('text', { props: { text: 'inside' } })] },
    });
    const buf = await renderCanvasDocx(canvas([page([pn, shapeBorder, shapeNoBorder, cond])]));
    expect(buf.length).toBeGreaterThan(0);
  });

  it('renders placeholder notes for non-DOCX element types and skips invisible elements', async () => {
    const types = ['pivot', 'chart', 'qr', 'barcode', 'signature', 'signature-field'];
    const placeholders = types.map((t) => el(t));
    const invisible = el('text', { visible: false, props: { text: 'nope' } });
    const buf = await renderCanvasDocx(canvas([page([...placeholders, invisible])]));
    expect(buf.length).toBeGreaterThan(0);
  });

  it('renders a multi-page (landscape) canvas — every page becomes a section', async () => {
    const p1 = page([el('text', { props: { text: 'p1' } })]);
    const p2 = page([el('text', { props: { text: 'p2' } })], { orientation: 'landscape' });
    const buf = await renderCanvasDocx(canvas([p1, p2]));
    expect(buf.length).toBeGreaterThan(0);
  });
});
