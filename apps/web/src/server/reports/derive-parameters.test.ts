import { describe, it, expect } from 'vitest';
import { deriveTemplateParameters } from './derive-parameters';
import type { Datasource, ParameterDef } from '@ga10/shared';

const ds = (over: Partial<Datasource>): Datasource => ({ id: 'd1', type: 'prisma-query', ...over });

describe('deriveTemplateParameters', () => {
  it('collects explicit datasource params', () => {
    const out = deriveTemplateParameters([ds({ params: [{ name: 'officeId', type: 'number', required: true }] })]);
    expect(out).toEqual([{ name: 'officeId', type: 'number', required: true }]);
  });

  it('dedupes a param name shared across datasources', () => {
    const out = deriveTemplateParameters([
      ds({ id: 'a', params: [{ name: 'status', type: 'string' }] }),
      ds({ id: 'b', params: [{ name: 'status', type: 'enum', options: ['x'] }] }),
    ]);
    expect(out).toHaveLength(1);
    expect(out[0]!.name).toBe('status');
  });

  it('adds an undeclared {{token}} used in a where clause as a string param', () => {
    const out = deriveTemplateParameters([ds({ where: { officeId: '{{officeId}}' }, params: [] })]);
    expect(out).toEqual([{ name: 'officeId', type: 'string', required: true }]);
  });

  it('ignores system tokens and nested paths', () => {
    const out = deriveTemplateParameters([ds({ where: { ownerId: '{{currentUser.id}}' }, params: [] })]);
    expect(out).toEqual([]);
  });

  it('preserves manual template params not driven by a datasource', () => {
    const existing: ParameterDef[] = [{ name: 'b', type: 'date' }];
    const out = deriveTemplateParameters([ds({ params: [{ name: 'a', type: 'string' }] })], existing);
    expect(out.map((p) => p.name).sort()).toEqual(['a', 'b']);
  });

  it('a datasource param overrides a same-named manual param', () => {
    const existing: ParameterDef[] = [{ name: 'a', type: 'string' }];
    const out = deriveTemplateParameters([ds({ params: [{ name: 'a', type: 'number' }] })], existing);
    expect(out).toEqual([{ name: 'a', type: 'number' }]);
  });
});
