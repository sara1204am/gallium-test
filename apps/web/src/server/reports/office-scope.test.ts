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

  it('matches the canonical role names (super_admin with underscore, not the legacy typo)', async () => {
    // Regression: the admin check spelled the role inline as `'superadmin'`
    // (no underscore), so every super_admin resolved as a scoped non-admin and
    // report queries threw `office_access_denied`. The query MUST target the
    // canonical `role.name` literals from packages/shared/src/roles.ts.
    findFirst.mockResolvedValue(null);
    findMany.mockResolvedValue([]);
    await resolveReportOfficeScope('some-user');
    expect(findFirst).toHaveBeenCalledTimes(1);
    const { where } = findFirst.mock.calls[0]?.[0] as {
      where: { role: { name: { in: string[] } } };
    };
    expect(where.role.name.in).toContain('super_admin');
    expect(where.role.name.in).toContain('admin');
    expect(where.role.name.in).not.toContain('superadmin');
  });

  it('scopes a non-admin user to their office memberships', async () => {
    findFirst.mockResolvedValue(null);
    findMany.mockResolvedValue([{ officeId: 'office-A' }, { officeId: 'office-B' }]);
    const scope = await resolveReportOfficeScope('scoped-user');
    expect(scope).toEqual({ isAdmin: false, officeIds: ['office-A', 'office-B'] });
  });
});
