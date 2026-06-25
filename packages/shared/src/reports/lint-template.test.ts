import { describe, expect, it } from 'vitest';
import { lintCanvas } from './lint-template';
import type { CanvasElement, CanvasPage, CanvasState, Datasource } from '../types/reports';

function el(partial: Partial<CanvasElement> & Pick<CanvasElement, 'id' | 'type'>): CanvasElement {
  // Default position sits INSIDE the default 20pt page margins so the geometry
  // rules (incl. element-outside-margin) don't flag the shared fixture.
  return {
    x: 30, y: 30, w: 100, h: 40, locked: false, visible: true, props: {},
    ...partial,
  };
}

function page(elements: CanvasElement[], partial: Partial<CanvasPage> = {}): CanvasPage {
  return {
    id: 'p1', size: 'A4', orientation: 'portrait',
    margins: { top: 20, right: 20, bottom: 20, left: 20 },
    elements,
    ...partial,
  };
}

function canvas(pages: CanvasPage[]): CanvasState {
  return { schemaVersion: 1, pages, selectedPageId: null, selectedElementIds: [] };
}

const staticDs: Datasource = { id: 'ds1', type: 'static', data: [{ a: 1 }], columns: [] };

// A text element with content so it isn't also flagged empty-value, isolating
// the geometry rules.
const textEl = (p: Partial<CanvasElement>) => el({ id: 'e1', type: 'text', props: { content: 'x' }, ...p });

describe('lintCanvas geometry', () => {
  it('reports no issues for a well-placed text element', () => {
    const res = lintCanvas(canvas([page([textEl({})])]), []);
    expect(res.issues).toHaveLength(0);
    expect(res.errorCount).toBe(0);
  });

  it('flags an element positioned entirely off the page as an error', () => {
    const res = lintCanvas(canvas([page([textEl({ x: 700, y: 50 })])]), []);
    expect(res.errorCount).toBe(1);
    expect(res.issues[0]).toMatchObject({ code: 'element-out-of-page', elementId: 'e1', pageNumber: 1 });
  });

  it('flags an element overflowing the page edge as a warning', () => {
    // A4 portrait height ≈ 841.89; y+h = 800+100 = 900 > page height.
    const res = lintCanvas(canvas([page([textEl({ x: 50, y: 800, h: 100 })])]), []);
    expect(res.warningCount).toBe(1);
    expect(res.issues[0]).toMatchObject({ code: 'element-overflow' });
  });

  it('flags an element inside the page but outside the margins as a warning', () => {
    // x=5,y=5 is within the A4 page but inside the 20pt margin gutter.
    const res = lintCanvas(canvas([page([textEl({ x: 5, y: 5 })])]), []);
    expect(res.warningCount).toBe(1);
    expect(res.issues[0]).toMatchObject({ code: 'element-outside-margin', elementId: 'e1', pageNumber: 1 });
  });

  it('does NOT double-flag: an off-page element reports only out-of-page (margin check skipped)', () => {
    const res = lintCanvas(canvas([page([textEl({ x: 700, y: 50 })])]), []);
    expect(res.issues).toHaveLength(1);
    expect(res.issues[0]!.code).toBe('element-out-of-page');
  });

  it('ignores hidden elements', () => {
    const res = lintCanvas(canvas([page([textEl({ x: 9000, visible: false })])]), []);
    expect(res.issues).toHaveLength(0);
  });
});

describe('lintCanvas empty value', () => {
  it('warns on a text element with no content, binding or formula', () => {
    const res = lintCanvas(canvas([page([el({ id: 'e1', type: 'text' })])]), []);
    expect(res.issues).toHaveLength(1);
    expect(res.issues[0]).toMatchObject({ code: 'empty-value', elementId: 'e1', elementType: 'text' });
  });

  it('warns on a number element with no value, binding or formula', () => {
    const res = lintCanvas(canvas([page([el({ id: 'e1', type: 'number' })])]), []);
    expect(res.issues.some((i) => i.code === 'empty-value')).toBe(true);
  });

  it('does NOT warn when the text has content', () => {
    const res = lintCanvas(canvas([page([el({ id: 'e1', type: 'text', props: { content: 'Hola' } })])]), []);
    expect(res.issues.some((i) => i.code === 'empty-value')).toBe(false);
  });

  it('does NOT warn when the element has a binding or formula', () => {
    const bound = lintCanvas(canvas([page([el({ id: 'e1', type: 'text', binding: 'name' })])]), []);
    expect(bound.issues.some((i) => i.code === 'empty-value')).toBe(false);
    const formula = lintCanvas(canvas([page([el({ id: 'e2', type: 'number', formula: 'SUM(ds.x)' })])]), []);
    expect(formula.issues.some((i) => i.code === 'empty-value')).toBe(false);
  });

  it('counts a number value of 0 as a value (not empty)', () => {
    const res = lintCanvas(canvas([page([el({ id: 'e1', type: 'number', props: { value: 0 } })])]), []);
    expect(res.issues.some((i) => i.code === 'empty-value')).toBe(false);
  });

  it('warns on an empty qr, barcode and image', () => {
    for (const type of ['qr', 'barcode', 'image'] as const) {
      const res = lintCanvas(canvas([page([el({ id: 'e1', type })])]), []);
      expect(res.issues.some((i) => i.code === 'empty-value')).toBe(true);
    }
  });

  it('does NOT flag a qr/image/barcode that has a value or src', () => {
    const qr = lintCanvas(canvas([page([el({ id: 'e1', type: 'qr', props: { value: 'https://x' } })])]), []);
    expect(qr.issues.some((i) => i.code === 'empty-value')).toBe(false);
    const img = lintCanvas(canvas([page([el({ id: 'e2', type: 'image', props: { src: 'https://x.png' } })])]), []);
    expect(img.issues.some((i) => i.code === 'empty-value')).toBe(false);
    const bc = lintCanvas(canvas([page([el({ id: 'e3', type: 'barcode', props: { value: '123' } })])]), []);
    expect(bc.issues.some((i) => i.code === 'empty-value')).toBe(false);
  });
});

describe('lintCanvas bindings', () => {
  it('errors when a data element exists but no datasource is defined', () => {
    const res = lintCanvas(canvas([page([el({ id: 'e1', type: 'table', props: { columns: [{ field: 'a' }] } })])]), []);
    expect(res.issues.some((i) => i.code === 'missing-datasource')).toBe(true);
  });

  it('errors when an element references a datasource that does not exist', () => {
    const res = lintCanvas(
      canvas([page([el({ id: 'e1', type: 'table', props: { datasourceId: 'gone', columns: [{ field: 'a' }] } })])]),
      [staticDs],
    );
    expect(res.issues.some((i) => i.code === 'broken-datasource' && i.elementId === 'e1')).toBe(true);
  });

  it('does not flag the AI placeholder datasource id', () => {
    const res = lintCanvas(
      canvas([page([el({ id: 'e1', type: 'table', props: { datasourceId: '__ds__', columns: [{ field: 'a' }] } })])]),
      [staticDs],
    );
    expect(res.issues.some((i) => i.code === 'broken-datasource')).toBe(false);
  });

  it('warns when several datasources exist and a data element has none selected', () => {
    const second: Datasource = { ...staticDs, id: 'ds2' };
    const res = lintCanvas(
      canvas([page([el({ id: 'e1', type: 'table', props: { columns: [{ field: 'a' }] } })])]),
      [staticDs, second],
    );
    expect(res.issues.some((i) => i.code === 'missing-binding')).toBe(true);
  });

  it('warns on a table with no columns', () => {
    const res = lintCanvas(
      canvas([page([el({ id: 'e1', type: 'table', props: { datasourceId: 'ds1' } })])]),
      [staticDs],
    );
    expect(res.issues.some((i) => i.code === 'empty-table')).toBe(true);
  });

  it('warns on a pivot missing its row/column/value fields', () => {
    const res = lintCanvas(
      canvas([page([el({ id: 'e1', type: 'pivot', props: { datasourceId: 'ds1' } })])]),
      [staticDs],
    );
    expect(res.issues.some((i) => i.code === 'empty-pivot')).toBe(true);
  });

  it('does NOT flag a fully-configured pivot as empty', () => {
    const res = lintCanvas(
      canvas([page([el({ id: 'e1', type: 'pivot', props: { datasourceId: 'ds1', rowField: 'r', colField: 'c', valueField: 'v' } })])]),
      [staticDs],
    );
    expect(res.issues.some((i) => i.code === 'empty-pivot')).toBe(false);
  });
});

describe('lintCanvas datasource health', () => {
  it('errors on a prisma-query datasource missing its model', () => {
    const ds: Datasource = { id: 'ds1', type: 'prisma-query' };
    const res = lintCanvas(canvas([page([])]), [ds]);
    expect(res.issues.some((i) => i.code === 'broken-datasource' && i.datasourceId === 'ds1')).toBe(true);
  });

  it('errors on a rest-api datasource missing its url', () => {
    const ds: Datasource = { id: 'ds1', type: 'rest-api' };
    const res = lintCanvas(canvas([page([])]), [ds]);
    expect(res.errorCount).toBe(1);
  });

  it('warns on an empty static datasource', () => {
    const ds: Datasource = { id: 'ds1', type: 'static', data: [] };
    const res = lintCanvas(canvas([page([])]), [ds]);
    expect(res.issues.some((i) => i.code === 'empty-datasource')).toBe(true);
  });

  it('aggregates error and warning counts', () => {
    const res = lintCanvas(
      canvas([page([
        el({ id: 'e1', type: 'text', x: 9000 }),                                  // error: off-page
        el({ id: 'e2', type: 'table', x: 50, y: 800, h: 100, props: {} }),        // warn: overflow + warn: empty-table
      ])]),
      [staticDs],
    );
    expect(res.errorCount).toBe(1);
    expect(res.warningCount).toBeGreaterThanOrEqual(2);
    expect(res.issues).toHaveLength(res.errorCount + res.warningCount);
  });
});
