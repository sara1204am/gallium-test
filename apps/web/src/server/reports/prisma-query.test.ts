import { describe, it, expect, vi, beforeEach } from 'vitest';

const beneficiaryFindMany = vi.fn().mockResolvedValue([]);
const catalogItemFindMany = vi.fn().mockResolvedValue([]);

vi.mock('@/server/prisma', () => ({
  prisma: {
    beneficiary: { findMany: (...a: unknown[]) => beneficiaryFindMany(...a) },
    catalog_item: { findMany: (...a: unknown[]) => catalogItemFindMany(...a) },
  },
}));

const resolveReportOfficeScope = vi.fn();
vi.mock('./office-scope', () => ({
  resolveReportOfficeScope: (...a: unknown[]) => resolveReportOfficeScope(...a),
}));

import { executePrismaQuery } from './prisma-query';

describe('executePrismaQuery RLS', () => {
  beforeEach(() => {
    beneficiaryFindMany.mockClear();
    catalogItemFindMany.mockClear();
    resolveReportOfficeScope.mockReset();
    resolveReportOfficeScope.mockResolvedValue({ isAdmin: false, officeIds: ['office-A'] });
  });

  it('forces the user office filter for office-scoped models', async () => {
    await executePrismaQuery(
      { model: 'beneficiary', where: { softDelete: false } },
      {},
      { userId: 'user-1' },
    );
    const arg = beneficiaryFindMany.mock.calls[0]![0] as { where: Record<string, unknown> };
    expect(arg.where.officeId).toEqual({ in: ['office-A'] });
    expect(arg.where.softDelete).toBe(false);
  });

  it('does not let a client where override the office filter', async () => {
    await executePrismaQuery(
      { model: 'beneficiary', where: { officeId: 'office-B' } },
      {},
      { userId: 'user-1' },
    );
    const arg = beneficiaryFindMany.mock.calls[0]![0] as { where: Record<string, unknown> };
    expect(arg.where.officeId).toEqual({ in: ['office-A'] });
  });

  it('lets an admin keep full access (no forced office filter)', async () => {
    resolveReportOfficeScope.mockResolvedValue({ isAdmin: true, officeIds: [] });
    await executePrismaQuery(
      { model: 'beneficiary', where: { softDelete: false } },
      {},
      { userId: 'admin-1' },
    );
    const arg = beneficiaryFindMany.mock.calls[0]![0] as { where: Record<string, unknown> };
    expect(arg.where.officeId).toBeUndefined();
    expect(arg.where.softDelete).toBe(false);
  });

  it('does not apply an office filter to non-office-scoped models', async () => {
    await executePrismaQuery(
      { model: 'catalog_item', where: { active: true } },
      {},
      { userId: 'user-1' },
    );
    const arg = catalogItemFindMany.mock.calls[0]![0] as { where: Record<string, unknown> };
    expect(arg.where.officeId).toBeUndefined();
    expect(arg.where.active).toBe(true);
    expect(resolveReportOfficeScope).not.toHaveBeenCalled();
  });

  it('rejects models removed from the whitelist for lacking office scoping (PII leak guard)', async () => {
    // form_response exposes submission `values` (PII) but has no officeId column,
    // so RLS cannot scope it — it must be rejected fail-closed (P0-1 follow-up).
    await expect(
      executePrismaQuery(
        { model: 'form_response', where: {} },
        {},
        { userId: 'user-1' },
      ),
    ).rejects.toThrow('model_not_allowed:form_response');
  });
});
