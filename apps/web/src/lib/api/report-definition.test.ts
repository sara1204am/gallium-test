/**
 * Unit tests for lib/api/report-definition.ts
 *
 * Covers:
 *  1. blankCanvas — returns a valid ReportCanvas with 5 bands.
 *  2. parseDefinition — maps raw API rows to typed ReportDefinition.
 *  3. parseDefinition — falls back to blank canvas when the raw canvas is invalid.
 *  4. parseDefinition — handles missing / null fields gracefully.
 */

import { describe, expect, it } from 'vitest';
import { reportCanvasSchema } from '@ga10/shared';
import { blankCanvas, parseDefinition } from './report-definition';

// ─── blankCanvas ──────────────────────────────────────────────────────────────

describe('blankCanvas', () => {
  it('returns a schema-valid ReportCanvas', () => {
    const canvas = blankCanvas();
    const result = reportCanvasSchema.safeParse(canvas);
    expect(result.success).toBe(true);
  });

  it('has schemaVersion 1', () => {
    expect(blankCanvas().schemaVersion).toBe(1);
  });

  it('has all five canonical band kinds', () => {
    const canvas = blankCanvas();
    const kinds = canvas.bands.map((b) => b.kind);
    for (const k of ['title', 'pageHeader', 'detail', 'summary', 'pageFooter']) {
      expect(kinds).toContain(k);
    }
  });

  it('starts with empty elements in every band', () => {
    const canvas = blankCanvas();
    for (const band of canvas.bands) {
      expect(band.elements).toHaveLength(0);
    }
  });

  it('page is A4 portrait', () => {
    const { page } = blankCanvas();
    expect(page.size).toBe('A4');
    expect(page.orientation).toBe('portrait');
  });
});

// ─── parseDefinition ─────────────────────────────────────────────────────────

const validCanvas = blankCanvas();

function makeRawRow(overrides: Record<string, unknown> = {}) {
  return {
    id: 'def-1',
    name: 'My Report',
    description: 'A description',
    queryKey: 'beneficiary-list',
    canvas: validCanvas,
    kind: 'report',
    tags: ['tag1'],
    thumbnail: null,
    status: 'draft',
    version: 3,
    createdBy: 'user-1',
    createdAt: '2026-01-01T00:00:00.000Z',
    updatedAt: 0,
    ...overrides,
  };
}

describe('parseDefinition', () => {
  it('maps a well-formed API row to a typed ReportDefinition', () => {
    const def = parseDefinition(makeRawRow());
    expect(def.id).toBe('def-1');
    expect(def.name).toBe('My Report');
    expect(def.description).toBe('A description');
    expect(def.queryKey).toBe('beneficiary-list');
    expect(def.kind).toBe('report');
    expect(def.tags).toEqual(['tag1']);
    expect(def.thumbnail).toBeNull();
    expect(def.status).toBe('draft');
    expect(def.version).toBe(3);
    expect(def.createdBy).toBe('user-1');
    expect(def.createdAt).toBe('2026-01-01T00:00:00.000Z');
  });

  it('canvas passes reportCanvasSchema when the raw canvas is valid', () => {
    const def = parseDefinition(makeRawRow());
    expect(reportCanvasSchema.safeParse(def.canvas).success).toBe(true);
  });

  it('falls back to blankCanvas when the raw canvas is invalid JSON', () => {
    const def = parseDefinition(makeRawRow({ canvas: { malformed: true } }));
    // Should still produce a valid canvas (blank fallback)
    expect(reportCanvasSchema.safeParse(def.canvas).success).toBe(true);
  });

  it('falls back to blankCanvas when canvas is null', () => {
    const def = parseDefinition(makeRawRow({ canvas: null }));
    expect(reportCanvasSchema.safeParse(def.canvas).success).toBe(true);
  });

  it('coerces missing name to empty string', () => {
    const def = parseDefinition(makeRawRow({ name: undefined }));
    expect(def.name).toBe('');
  });

  it('coerces missing version to 1', () => {
    const def = parseDefinition(makeRawRow({ version: undefined }));
    expect(def.version).toBe(1);
  });

  it('defaults kind to "report" when missing', () => {
    const def = parseDefinition(makeRawRow({ kind: undefined }));
    expect(def.kind).toBe('report');
  });

  it('coerces tags to empty array when missing', () => {
    const def = parseDefinition(makeRawRow({ tags: undefined }));
    expect(def.tags).toEqual([]);
  });

  it('handles template kind', () => {
    const def = parseDefinition(makeRawRow({ kind: 'template' }));
    expect(def.kind).toBe('template');
  });
});
