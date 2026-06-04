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
