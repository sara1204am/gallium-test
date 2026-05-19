/**
 * Tests for report-templates.ts
 *
 * Asserts:
 *  1. Every template in REPORT_TEMPLATES passes reportCanvasSchema.safeParse.
 *  2. Each template has a unique id.
 *  3. Each template's queryKey matches one of the known runner.ts whitelist keys.
 *  4. Each canvas's dataSources reference the expected queryKey.
 */

import { describe, expect, it } from 'vitest';
import { reportCanvasSchema } from '@ga10/shared';
import { REPORT_TEMPLATES } from './report-templates';

const KNOWN_QUERY_KEYS = new Set(['beneficiary-list', 'office-list', 'dms-stats']);

describe('REPORT_TEMPLATES — schema validity', () => {
  it('exports a non-empty array', () => {
    expect(REPORT_TEMPLATES).toBeInstanceOf(Array);
    expect(REPORT_TEMPLATES.length).toBeGreaterThan(0);
  });

  it('covers all three registered data sources', () => {
    const queryKeys = new Set(REPORT_TEMPLATES.map((t) => t.queryKey));
    expect(queryKeys.has('beneficiary-list')).toBe(true);
    expect(queryKeys.has('office-list')).toBe(true);
    expect(queryKeys.has('dms-stats')).toBe(true);
  });

  it('has unique template ids', () => {
    const ids = REPORT_TEMPLATES.map((t) => t.id);
    const unique = new Set(ids);
    expect(unique.size).toBe(ids.length);
  });

  for (const template of REPORT_TEMPLATES) {
    describe(`template "${template.id}"`, () => {
      it('has a non-empty id, name, description, and queryKey', () => {
        expect(template.id).toBeTruthy();
        expect(template.name).toBeTruthy();
        expect(template.description).toBeTruthy();
        expect(template.queryKey).toBeTruthy();
      });

      it('has a queryKey from the known runner.ts whitelist', () => {
        expect(KNOWN_QUERY_KEYS.has(template.queryKey)).toBe(true);
      });

      it('canvas passes reportCanvasSchema.safeParse', () => {
        const result = reportCanvasSchema.safeParse(template.canvas);
        if (!result.success) {
          // Surface the detailed Zod errors for debugging.
          throw new Error(
            `Template "${template.id}" canvas is invalid:\n${JSON.stringify(result.error.flatten(), null, 2)}`,
          );
        }
        expect(result.success).toBe(true);
      });

      it('canvas.dataSources[0].queryKey matches template.queryKey', () => {
        const ds = template.canvas.dataSources[0];
        expect(ds).toBeDefined();
        expect(ds?.queryKey).toBe(template.queryKey);
      });

      it('canvas has the expected five band kinds', () => {
        const kinds = template.canvas.bands.map((b) => b.kind);
        expect(kinds).toContain('title');
        expect(kinds).toContain('pageHeader');
        expect(kinds).toContain('detail');
        expect(kinds).toContain('summary');
        expect(kinds).toContain('pageFooter');
      });

      it('detail band has repeatsOver set to "main"', () => {
        const detail = template.canvas.bands.find((b) => b.kind === 'detail');
        expect(detail?.repeatsOver).toBe('main');
      });

      it('canvas schemaVersion is 1', () => {
        expect(template.canvas.schemaVersion).toBe(1);
      });
    });
  }
});
