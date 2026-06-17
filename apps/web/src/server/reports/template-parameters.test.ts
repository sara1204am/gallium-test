import { describe, it, expect, vi } from 'vitest';

// The query registry pulls in the QueryFns which import the prisma client; stub it
// so this stays a pure unit test (we never run a query here).
vi.mock('@/server/prisma', () => ({ prisma: {} }));

import { effectiveTemplateParameters } from './template-parameters';
import type { Datasource, ParameterDef } from '@ga10/shared';

const ds = (o: Partial<Datasource>): Datasource =>
  ({ id: 'd1', name: 'n', type: 'internal', ...o } as Datasource);

describe('effectiveTemplateParameters', () => {
  it("surfaces an internal query's intrinsic params (beneficiary-list → officeId, status)", () => {
    const out = effectiveTemplateParameters([ds({ type: 'internal', queryKey: 'beneficiary-list' })], []);
    const names = out.map((p) => p.name);
    expect(names).toContain('officeId');
    expect(names).toContain('status');
    expect(out.find((p) => p.name === 'officeId')?.required).toBe(false);
  });

  it('adds nothing for a static datasource (dialog stays param-free → preview shows)', () => {
    expect(effectiveTemplateParameters([ds({ type: 'static' })], [])).toEqual([]);
  });

  it('keeps an explicit datasource/template param over the query default of the same name', () => {
    const explicit: ParameterDef = { name: 'status', type: 'enum', required: true, options: ['active'] };
    const out = effectiveTemplateParameters([ds({ type: 'internal', queryKey: 'beneficiary-list', params: [explicit] })], []);
    expect(out.find((p) => p.name === 'status')?.type).toBe('enum');
  });
});
