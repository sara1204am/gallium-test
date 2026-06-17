import { describe, it, expect, vi, beforeEach } from 'vitest';

const resolveDatasource = vi.fn().mockResolvedValue([]);
vi.mock('./datasource-resolver', () => ({
  resolveDatasource: (...a: unknown[]) => resolveDatasource(...a),
}));

import { resolveTemplateData } from './resolve-template-data';
import type { Datasource } from '@ga10/shared';

describe('resolveTemplateData system-var threading (P1-5)', () => {
  beforeEach(() => resolveDatasource.mockClear());

  it('threads the system context (currentUser.id + reportId) to each datasource', async () => {
    const ds: Datasource = { id: 'ds1', type: 'static', data: [] };
    const sys = { currentUser: { id: 'u1' }, reportId: 'rep-1', currentDate: new Date() };

    await resolveTemplateData([ds], {}, 'u1', sys);

    expect(resolveDatasource).toHaveBeenCalledWith(ds, {}, 'u1', sys);
    const passedSys = resolveDatasource.mock.calls[0]?.[3] as typeof sys;
    expect(passedSys.currentUser.id).toBe('u1');
    expect(passedSys.reportId).toBe('rep-1');
  });
});
