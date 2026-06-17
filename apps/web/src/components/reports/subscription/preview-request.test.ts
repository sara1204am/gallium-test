import { describe, expect, it } from 'vitest';
import type { Datasource } from '@ga10/shared';
import { buildPreviewRequest } from './preview-request';

describe('buildPreviewRequest', () => {
  it('maps an internal datasource', () => {
    const ds: Datasource = { id: 'ds1', type: 'internal', queryKey: 'beneficiary-detail' };
    const req = buildPreviewRequest(ds, { id: 'abc' });
    expect(req).toMatchObject({ type: 'internal', queryKey: 'beneficiary-detail', params: { id: 'abc' }, take: 50 });
  });
  it('maps a prisma-query datasource', () => {
    const ds: Datasource = { id: 'ds2', type: 'prisma-query', model: 'beneficiary', where: { status: '{{status}}' } };
    const req = buildPreviewRequest(ds, { status: 'active' });
    expect(req).toMatchObject({ type: 'prisma-query', model: 'beneficiary', where: { status: '{{status}}' }, params: { status: 'active' } });
  });
});
