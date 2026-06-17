import { describe, it, expect, vi, beforeEach } from 'vitest';

const findFirst = vi.fn();
const findMany = vi.fn();
vi.mock('@/server/prisma', () => ({
  prisma: {
    role_mapping: { findFirst: (...a: unknown[]) => findFirst(...a) },
    user_office: { findMany: (...a: unknown[]) => findMany(...a) },
  },
}));

import { resolveReportOfficeScope, REPORTS_SERVICE_ACCOUNT_USER_ID } from './office-scope';

describe('resolveReportOfficeScope', () => {
  beforeEach(() => {
    findFirst.mockReset();
    findMany.mockReset();
  });

  it('treats the service account as admin without hitting the DB (P1-4 runAsService)', async () => {
    const scope = await resolveReportOfficeScope(REPORTS_SERVICE_ACCOUNT_USER_ID);
    expect(scope).toEqual({ isAdmin: true, officeIds: [] });
    expect(findFirst).not.toHaveBeenCalled();
    expect(findMany).not.toHaveBeenCalled();
  });

  it('returns admin scope for an admin user', async () => {
    findFirst.mockResolvedValue({ id: 'rm-1' });
    const scope = await resolveReportOfficeScope('admin-user');
    expect(scope.isAdmin).toBe(true);
  });

  it('scopes a non-admin user to their office memberships', async () => {
    findFirst.mockResolvedValue(null);
    findMany.mockResolvedValue([{ officeId: 'office-A' }, { officeId: 'office-B' }]);
    const scope = await resolveReportOfficeScope('scoped-user');
    expect(scope).toEqual({ isAdmin: false, officeIds: ['office-A', 'office-B'] });
  });
});
