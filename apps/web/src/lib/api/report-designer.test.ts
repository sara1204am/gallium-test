/**
 * Unit tests for lib/api/report-designer.ts
 *
 * This module is the client API surface for the Report Designer.
 * Until UX-INT wires the real endpoints it falls back to mocks; we test the
 * mock paths by forcing the `tryCall` fetch to fail (network not available in
 * unit tests) which triggers the fallback code paths.
 *
 * Note: `fetch` is not available in the test environment (jsdom is not loaded);
 * any call that would reach the network will throw, triggering the catch branch
 * which is exactly what we want to test.
 *
 * Covers:
 *  1. suggestLayout — falls back to mockSuggestedCanvas; result passes Zod.
 *  2. listDataSources — falls back to MOCK_DATA_SOURCES; non-empty array.
 *  3. listReportTemplates — falls back to MOCK_TEMPLATES; non-empty array.
 *  4. renderPreview — falls back to mockPreviewHtml; returns an HTML string.
 */

import { describe, expect, it, vi } from 'vitest';
import { reportCanvasSchema } from '@ga10/shared';

// Mock `fetch` globally so network calls throw without needing a real server.
vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('network unavailable')));
// crypto.randomUUID: provide a proper UUID v4 pattern so Zod z.string().uuid() passes.
let uuidCounter = 0;
vi.stubGlobal('crypto', {
  randomUUID: vi.fn().mockImplementation(() => {
    uuidCounter += 1;
    const hex = uuidCounter.toString(16).padStart(8, '0');
    return `${hex}-0000-4000-8000-000000000000`;
  }),
});

import {
  suggestLayout,
  listDataSources,
  listReportTemplates,
  renderPreview,
} from './report-designer';
import { blankCanvas } from './report-definition';

// ─── suggestLayout ────────────────────────────────────────────────────────────

describe('suggestLayout (mock fallback)', () => {
  it('returns a schema-valid ReportCanvas', async () => {
    const canvas = await suggestLayout('beneficiary-list');
    const result = reportCanvasSchema.safeParse(canvas);
    expect(result.success).toBe(true);
  });

  it('includes the requested queryKey in dataSources', async () => {
    const canvas = await suggestLayout('office-list');
    expect(canvas.dataSources[0]?.queryKey).toBe('office-list');
  });

  it('returns a non-trivial canvas (has elements or variables) for a known data source', async () => {
    const canvas = await suggestLayout('beneficiary-list');
    const hasElements = canvas.bands.some((b) => b.elements.length > 0);
    const hasVariables = canvas.variables.length > 0;
    expect(hasElements || hasVariables).toBe(true);
  });

  it('returns a valid canvas even for an unknown queryKey', async () => {
    const canvas = await suggestLayout('unknown-key');
    const result = reportCanvasSchema.safeParse(canvas);
    expect(result.success).toBe(true);
  });
});

// ─── listDataSources ──────────────────────────────────────────────────────────

describe('listDataSources (mock fallback)', () => {
  it('returns a non-empty array', async () => {
    const sources = await listDataSources();
    expect(Array.isArray(sources)).toBe(true);
    expect(sources.length).toBeGreaterThan(0);
  });

  it('every data source has queryKey, label, and columns', async () => {
    const sources = await listDataSources();
    for (const source of sources) {
      expect(source.queryKey).toBeTruthy();
      expect(source.label).toBeTruthy();
      expect(Array.isArray(source.columns)).toBe(true);
      expect(source.columns.length).toBeGreaterThan(0);
    }
  });

  it('covers beneficiary-list, office-list, and dms-stats', async () => {
    const sources = await listDataSources();
    const keys = new Set(sources.map((s) => s.queryKey));
    expect(keys.has('beneficiary-list')).toBe(true);
    expect(keys.has('office-list')).toBe(true);
    expect(keys.has('dms-stats')).toBe(true);
  });
});

// ─── listReportTemplates ──────────────────────────────────────────────────────

describe('listReportTemplates (mock fallback)', () => {
  it('returns a non-empty array', async () => {
    const templates = await listReportTemplates();
    expect(Array.isArray(templates)).toBe(true);
    expect(templates.length).toBeGreaterThan(0);
  });

  it('every template has id, name, description, queryKey, and canvas', async () => {
    const templates = await listReportTemplates();
    for (const tpl of templates) {
      expect(tpl.id).toBeTruthy();
      expect(tpl.name).toBeTruthy();
      expect(tpl.description).toBeTruthy();
      expect(tpl.queryKey).toBeTruthy();
      expect(tpl.canvas).toBeDefined();
    }
  });
});

// ─── renderPreview ────────────────────────────────────────────────────────────

describe('renderPreview (mock fallback)', () => {
  it('returns a string starting with <!doctype html>', async () => {
    const canvas = blankCanvas();
    const html = await renderPreview('new', canvas);
    expect(typeof html).toBe('string');
    expect(html.toLowerCase()).toContain('<!doctype html>');
  });

  it('includes a section for each band in the canvas', async () => {
    const canvas = blankCanvas();
    const html = await renderPreview('new', canvas);
    // The mock renders each band as a <section> element
    const sectionCount = (html.match(/<section/g) ?? []).length;
    expect(sectionCount).toBe(canvas.bands.length);
  });

  it('reflects portrait page width for portrait orientation', async () => {
    const canvas = blankCanvas();
    canvas.page.orientation = 'portrait';
    const html = await renderPreview('new', canvas);
    // Portrait A4 is 794px wide in the mock
    expect(html).toContain('794');
  });

  it('reflects landscape page width for landscape orientation', async () => {
    const canvas = blankCanvas();
    canvas.page.orientation = 'landscape';
    const html = await renderPreview('new', canvas);
    // Landscape A4 is 1123px wide in the mock
    expect(html).toContain('1123');
  });
});
