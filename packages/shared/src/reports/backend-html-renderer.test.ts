import { describe, expect, it } from 'vitest';
import type { CanvasElement, CanvasPage, CanvasState } from '../types/reports';
import { renderCanvasHtml } from './backend-html-renderer';

function el(partial: Partial<CanvasElement> & Pick<CanvasElement, 'type'>): CanvasElement {
  return {
    id: partial.id ?? `el-${Math.random().toString(36).slice(2)}`,
    type: partial.type,
    x: partial.x ?? 0,
    y: partial.y ?? 0,
    w: partial.w ?? 200,
    h: partial.h ?? 100,
    locked: partial.locked ?? false,
    visible: partial.visible ?? true,
    conditionalExpr: partial.conditionalExpr,
    binding: partial.binding,
    formula: partial.formula,
    style: partial.style,
    props: partial.props ?? {},
  };
}

function page(elements: CanvasElement[], overrides: Partial<CanvasPage> = {}): CanvasPage {
  return {
    id: overrides.id ?? 'page-1',
    size: overrides.size ?? 'A4',
    orientation: overrides.orientation ?? 'portrait',
    margins: overrides.margins ?? { top: 40, right: 40, bottom: 40, left: 40 },
    elements,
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

describe('renderCanvasHtml', () => {
  it('renders ALL pages (data-page-0 and data-page-1 present for a 2-page canvas)', () => {
    const c = canvas([
      page([el({ type: 'text', props: { text: 'First page' } })], { id: 'p0' }),
      page([el({ type: 'text', props: { text: 'Second page' } })], { id: 'p1' }),
    ]);

    const html = renderCanvasHtml(c, {});

    expect(html).toContain('data-page-0');
    expect(html).toContain('data-page-1');
    expect(html).toContain('First page');
    expect(html).toContain('Second page');
  });

  it('interpolates {{token}} in text from the resolved data', () => {
    const c = canvas([
      page([
        el({
          type: 'text',
          props: { datasourceId: 'ds1', text: 'Hello {{name}}!' },
        }),
      ]),
    ]);

    const html = renderCanvasHtml(c, { ds1: [{ name: 'Sara' }] });

    expect(html).toContain('Hello Sara!');
  });

  it('a bound text shows the data value, never the leftover literal content', () => {
    const bound = (data: Record<string, unknown[]>) => renderCanvasHtml(
      canvas([page([el({
        type: 'text',
        binding: 'name',
        props: { datasourceId: 'ds1', content: 'Texto nuevo' }, // leftover default
      })])]),
      data,
    );

    // Has data → shows it, NOT the default content.
    const withData = bound({ ds1: [{ name: 'Oficina Norte' }] });
    expect(withData).toContain('Oficina Norte');
    expect(withData).not.toContain('Texto nuevo');

    // Missing value → empty, still NOT the default content ("data always wins").
    expect(bound({ ds1: [{}] })).not.toContain('Texto nuevo');
  });

  it('renders a chart element with non-empty chart markup (svg)', () => {
    const c = canvas([
      page([
        el({
          type: 'chart',
          w: 300,
          h: 200,
          props: {
            datasourceId: 'ds1',
            chartType: 'bar',
            xField: 'label',
            yField: 'value',
          },
        }),
      ]),
    ]);

    const html = renderCanvasHtml(c, {
      ds1: [
        { label: 'A', value: 10 },
        { label: 'B', value: 20 },
      ],
    });

    expect(html).toContain('<svg');
    expect(html).toContain('<rect');
  });

  it('renders a pie chart with a legend (swatches + category labels and %)', () => {
    const c = canvas([
      page([
        el({
          type: 'chart',
          w: 240,
          h: 200,
          props: { datasourceId: 'ds1', chartType: 'pie', xField: 'status', yField: 'n' },
        }),
      ]),
    ]);

    const html = renderCanvasHtml(c, {
      ds1: [
        { status: 'active', n: 30 },
        { status: 'inactive', n: 10 },
      ],
    });

    expect(html).toContain('<path');      // pie slices
    expect(html).toContain('<rect');      // legend colour swatch
    expect(html).toContain('active 75%'); // legend label + percentage
    expect(html).toContain('inactive 25%');
  });

  it('pie legend position: a right/left legend places the pie center off-center (printed beside it)', () => {
    function pieHtml(legendPosition: string): string {
      return renderCanvasHtml(
        canvas([
          page([
            el({
              type: 'chart',
              w: 300,
              h: 200,
              props: { datasourceId: 'ds1', chartType: 'pie', xField: 'status', yField: 'n', legendPosition },
            }),
          ]),
        ]),
        { ds1: [{ status: 'a', n: 30 }, { status: 'b', n: 10 }] },
      );
    }
    // Bottom legend: pie is horizontally centered (cx = W/2 = 150).
    expect(pieHtml('bottom')).toMatch(/<path d="M 150 /);
    // Right legend: pie shifts left of center (cx < 150) → different geometry printed.
    const right = pieHtml('right');
    expect(right).not.toMatch(/<path d="M 150 /);
    // Legend swatch sits to the right of the pie area (x clearly > half width).
    expect(right).toMatch(/<rect x="(1[6-9]\d|2\d\d)"/); // legend x >= ~160
    // Left legend: legend swatch sits near the left edge (x = 4).
    expect(pieHtml('left')).toContain('<rect x="4"');
  });

  it('pie falls back to counting per category when yField is non-numeric/all-zero (still draws slices)', () => {
    const c = canvas([
      page([
        el({
          type: 'chart',
          w: 240,
          h: 200,
          // yField points at a text column → Number() is NaN for every row.
          props: { datasourceId: 'ds1', chartType: 'pie', xField: 'product', yField: 'product' },
        }),
      ]),
    ]);

    const html = renderCanvasHtml(c, {
      ds1: [
        { product: 'A' },
        { product: 'A' },
        { product: 'B' },
        { product: 'C' },
      ],
    });

    // Without the fallback every slice had zero area (no <path>/<circle>) and only
    // the legend showed. Counting gives A=50%, B=25%, C=25% → real slices render.
    expect(html).toMatch(/<path|<circle/);
    expect(html).toContain('A 50%');
    expect(html).toContain('B 25%');
  });

  it('pie with a single category renders a full <circle (not a degenerate arc)', () => {
    const c = canvas([
      page([
        el({
          type: 'chart',
          w: 240,
          h: 200,
          props: { datasourceId: 'ds1', chartType: 'pie', xField: 'status', yField: 'n' },
        }),
      ]),
    ]);

    const html = renderCanvasHtml(c, { ds1: [{ status: 'only', n: 42 }] });

    expect(html).toContain('<circle');
    expect(html).toContain('only 100%');
  });

  it('paginates a long table onto continuation pages (header repeats, all rows printed)', () => {
    const c = canvas([
      page([
        el({
          type: 'table',
          h: 90, // small box → only a few rows fit per page
          style: { fontSize: 9 },
          props: {
            datasourceId: 'ds1',
            showHeader: true,
            columns: [{ field: 'name', header: 'Nombre' }, { field: 'amount', header: 'Monto', format: 'number' }],
          },
        }),
      ]),
    ]);
    const rows = Array.from({ length: 100 }, (_, i) => ({ name: `Item ${i}`, amount: i }));
    const html = renderCanvasHtml(c, { ds1: rows });

    // More than one page was produced.
    expect(html).toContain('data-page-0');
    expect(html).toContain('data-page-1');
    // The header repeats on continuation pages (appears once per page).
    const headerCount = (html.match(/Nombre/g) ?? []).length;
    expect(headerCount).toBeGreaterThan(1);
    // First and last rows are both present (nothing clipped).
    expect(html).toContain('Item 0');
    expect(html).toContain('Item 99');
  });

  it('renders per-group subtotals and a grand total (#8)', () => {
    const c = canvas([
      page([
        el({
          type: 'table',
          h: 400,
          props: {
            datasourceId: 'ds1',
            showHeader: true,
            groupBy: 'region',
            subtotals: true,
            showTotals: true,
            columns: [
              { field: 'region', header: 'Región' },
              { field: 'amount', header: 'Monto', format: 'number' },
            ],
          },
        }),
      ]),
    ]);
    const html = renderCanvasHtml(c, {
      ds1: [
        { region: 'North', amount: 10 },
        { region: 'North', amount: 20 },
        { region: 'South', amount: 5 },
      ],
    });
    // Two group subtotals + one grand total label.
    expect((html.match(/Subtotal/g) ?? []).length).toBe(2);
    expect(html).toContain('Total');
    // North subtotal = 30, grand total = 35 (toLocaleString of plain ints here).
    expect(html).toContain('30');
    expect(html).toContain('35');
  });

  it('renders a pivot / cross-tab matrix (#11)', () => {
    const c = canvas([
      page([
        el({
          type: 'pivot',
          h: 300,
          props: { datasourceId: 'ds1', rowField: 'region', colField: 'quarter', valueField: 'amount' },
        }),
      ]),
    ]);
    const html = renderCanvasHtml(c, {
      ds1: [
        { region: 'North', quarter: 'Q1', amount: 10 },
        { region: 'North', quarter: 'Q2', amount: 20 },
        { region: 'South', quarter: 'Q1', amount: 5 },
        { region: 'North', quarter: 'Q1', amount: 7 },
      ],
    });
    expect(html).toContain('Q1');
    expect(html).toContain('Q2');
    expect(html).toContain('North');
    expect(html).toContain('South');
    expect(html).toContain('17'); // North/Q1 = 10 + 7
    expect(html).toContain('42'); // grand total
  });

  it('renders header/footer zones (template bands) on the page', () => {
    const c: CanvasState = {
      schemaVersion: 1,
      selectedPageId: null,
      selectedElementIds: [],
      header: { enabled: true, height: 50, elements: [el({ type: 'text', x: 10, y: 10, props: { text: 'MI CABECERA' } })] },
      footer: { enabled: true, height: 30, elements: [el({ type: 'text', x: 10, y: 5, props: { text: 'MI PIE' } })] },
      pages: [page([el({ type: 'text', props: { text: 'cuerpo' } })])],
    };
    const html = renderCanvasHtml(c, {});
    expect(html).toContain('report-header');
    expect(html).toContain('MI CABECERA');
    expect(html).toContain('report-footer');
    expect(html).toContain('MI PIE');
  });

  it('offsets the body below the reserved header band so content does not overlap', () => {
    const c: CanvasState = {
      schemaVersion: 1,
      selectedPageId: null,
      selectedElementIds: [],
      header: { enabled: true, height: 50, elements: [el({ type: 'text', props: { text: 'CAB' } })] },
      pages: [page([el({ type: 'text', x: 0, y: 0, props: { text: 'cuerpo' } })])],
    };
    const html = renderCanvasHtml(c, {});
    // The body wrapper starts at the header band height (50px), not at the top.
    expect(html).toContain('report-body');
    expect(html).toContain('top:50px');
  });

  it('does not offset the body when no header is enabled', () => {
    const c = canvas([page([el({ type: 'text', x: 0, y: 0, props: { text: 'cuerpo' } })])]);
    const html = renderCanvasHtml(c, {});
    expect(html).toContain('class="report-body" style="position:absolute;top:0px');
  });

  it('places page elements at absolute coordinates (no margin double-offset)', () => {
    const c = canvas([page([el({ type: 'text', x: 50, y: 70, props: { text: 'abs' } })])]);
    const html = renderCanvasHtml(c, {});
    // The element keeps its own x/y; there is no margin-inset content wrapper.
    expect(html).toContain('left:50px');
    expect(html).toContain('top:70px');
    expect(html).not.toContain('report-content');
  });

  it('evaluates a calculated table column per row (expression, not a raw field)', () => {
    const c = canvas([
      page([
        el({
          type: 'table',
          props: {
            datasourceId: 'ds1',
            columns: [
              { field: 'a', header: 'A' },
              { field: '_calc_1', header: 'Sum', expression: '{{a}} + {{b}}' },
            ],
          },
        }),
      ]),
    ]);

    const html = renderCanvasHtml(c, { ds1: [{ a: 2, b: 3 }, { a: 10, b: 5 }] });

    expect(html).toContain('>5<');  // {{a}}+{{b}} for row 1
    expect(html).toContain('>15<'); // row 2
  });

  it('honors a display condition on a NORMAL element (not just the conditional wrapper)', () => {
    const render = (activo: boolean) => renderCanvasHtml(
      canvas([page([el({
        type: 'text',
        conditionalExpr: '{{activo}} === true',
        props: { datasourceId: 'ds1', text: 'SOLO SI ACTIVO' },
      })])]),
      { ds1: [{ activo }] },
    );
    // Condition true → element renders; false → it is hidden entirely.
    expect(render(true)).toContain('SOLO SI ACTIVO');
    expect(render(false)).not.toContain('SOLO SI ACTIVO');
  });

  it('renders a qr element with an <img data URI (not empty)', () => {
    const c = canvas([
      page([
        el({
          type: 'qr',
          props: { value: 'https://example.com/verify/abc' },
        }),
      ]),
    ]);

    const html = renderCanvasHtml(c, {});

    expect(html).toMatch(/<img[^>]+src="data:image\/(png|gif|jpeg|svg\+xml);base64,/);
  });

  it('escapes interpolated data to prevent HTML injection', () => {
    const c = canvas([
      page([
        el({
          type: 'text',
          props: { datasourceId: 'ds1', text: '{{payload}}' },
        }),
      ]),
    ]);

    const html = renderCanvasHtml(c, {
      ds1: [{ payload: '<script>alert(1)</script>' }],
    });

    expect(html).not.toContain('<script>alert(1)</script>');
    expect(html).toContain('&lt;script&gt;');
  });
});
