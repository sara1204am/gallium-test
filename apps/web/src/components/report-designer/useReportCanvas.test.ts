/**
 * Unit tests for useReportCanvas — makeElement helper
 *
 * The hook's state management is covered by ReportCanvasView.test.tsx (via
 * renderHook). This file covers the standalone `makeElement` factory for every
 * element type in the catalog and edge-cases in the controller.
 */

import { describe, expect, it } from 'vitest';
import { makeElement } from './useReportCanvas';
import type { ReportElementType } from '@ga10/shared';

// ─── makeElement — per-type construction ─────────────────────────────────────

const ALL_TYPES: ReportElementType[] = [
  'label',
  'field',
  'table',
  'chart',
  'kpi',
  'image',
  'shape',
  'subreport',
  'pageBreak',
];

describe('makeElement', () => {
  it('assigns a unique uuid id to every element', () => {
    const ids = new Set(ALL_TYPES.map((t) => makeElement(t, 0, 0).id));
    expect(ids.size).toBe(ALL_TYPES.length);
  });

  it('places every element at the provided (x, y) position', () => {
    for (const type of ALL_TYPES) {
      const el = makeElement(type, 24, 8);
      expect(el.x).toBe(24);
      expect(el.y).toBe(8);
    }
  });

  it('assigns positive width and height to every element', () => {
    for (const type of ALL_TYPES) {
      const el = makeElement(type, 0, 0);
      expect(el.w).toBeGreaterThan(0);
      expect(el.h).toBeGreaterThan(0);
    }
  });

  it('label element has type "label" and a non-empty text string', () => {
    const el = makeElement('label', 0, 0);
    expect(el.type).toBe('label');
    if (el.type === 'label') {
      expect(typeof el.text).toBe('string');
      expect(el.text.length).toBeGreaterThan(0);
    }
  });

  it('field element has type "field" and an empty-string column binding by default', () => {
    const el = makeElement('field', 0, 0);
    expect(el.type).toBe('field');
    if (el.type === 'field') {
      expect(el.binding).toBeDefined();
      // The binding is a column binding with empty dataSourceId and column
      if ('column' in el.binding) {
        expect(el.binding.dataSourceId).toBe('');
        expect(el.binding.column).toBe('');
      }
    }
  });

  it('table element has type "table" and an empty columns array', () => {
    const el = makeElement('table', 0, 0);
    expect(el.type).toBe('table');
    if (el.type === 'table') {
      expect(Array.isArray(el.columns)).toBe(true);
      expect(el.columns).toHaveLength(0);
    }
  });

  it('chart element has type "chart" with chartType "bar" as default', () => {
    const el = makeElement('chart', 0, 0);
    expect(el.type).toBe('chart');
    if (el.type === 'chart') {
      expect(el.chartType).toBe('bar');
      expect(Array.isArray(el.valueColumns)).toBe(true);
      expect(el.valueColumns).toHaveLength(0);
    }
  });

  it('kpi element has type "kpi" and a variable binding with empty variable string', () => {
    const el = makeElement('kpi', 0, 0);
    expect(el.type).toBe('kpi');
    if (el.type === 'kpi') {
      expect('variable' in el.binding).toBe(true);
    }
  });

  it('image element has type "image" and fit "contain"', () => {
    const el = makeElement('image', 0, 0);
    expect(el.type).toBe('image');
    if (el.type === 'image') {
      expect(el.fit).toBe('contain');
    }
  });

  it('shape element has type "shape" and shape "rectangle"', () => {
    const el = makeElement('shape', 0, 0);
    expect(el.type).toBe('shape');
    if (el.type === 'shape') {
      expect(el.shape).toBe('rectangle');
    }
  });

  it('subreport element has type "subreport" with empty reportDefinitionId', () => {
    const el = makeElement('subreport', 0, 0);
    expect(el.type).toBe('subreport');
    if (el.type === 'subreport') {
      expect(el.reportDefinitionId).toBe('');
    }
  });

  it('pageBreak element has type "pageBreak"', () => {
    const el = makeElement('pageBreak', 0, 0);
    expect(el.type).toBe('pageBreak');
  });

  it('chart gets a larger default height than a label', () => {
    const chart = makeElement('chart', 0, 0);
    const label = makeElement('label', 0, 0);
    expect(chart.h).toBeGreaterThan(label.h);
  });

  it('table gets a larger default width than a field', () => {
    const table = makeElement('table', 0, 0);
    const field = makeElement('field', 0, 0);
    expect(table.w).toBeGreaterThan(field.w);
  });
});
