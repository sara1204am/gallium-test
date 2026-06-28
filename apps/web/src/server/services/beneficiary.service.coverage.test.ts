// Gap coverage for beneficiary.service: the existing .test.ts covers
// list/get/create/update/delete + office-scope. This covers the remaining
// exported functions — exportBeneficiariesService, restoreBeneficiaryService,
// and bulkBeneficiaryService.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as acl from '../auth/acl';
import * as repo from '../repositories/beneficiary.repository';
import * as catalogRepo from '../repositories/catalog.repository';
import * as runtime from '../system-settings/runtime';
import * as colPerms from './browser-column-permissions';
import type { RequestContext } from '../http/context';
import { ForbiddenError, NotFoundError } from '../http/errors';

vi.mock('../auth/acl', () => ({ enforce: vi.fn() }));
vi.mock('../repositories/office.repository', () => ({
  getOfficeIdsWithDescendants: vi.fn((_p: unknown, ids: string[]) => Promise.resolve(ids)),
}));
vi.mock('../repositories/beneficiary.repository', () => ({
  listBeneficiaries: vi.fn(),
  findBeneficiaryById: vi.fn(),
  createBeneficiary: vi.fn(),
  updateBeneficiary: vi.fn(),
  restoreBeneficiary: vi.fn(),
  checkEmailExists: vi.fn(),
  checkUsernameExists: vi.fn(),
}));
vi.mock('../repositories/catalog.repository', () => ({
  findCatalogByCode: vi.fn(),
  findItemsByCatalog: vi.fn(),
}));
vi.mock('../system-settings/runtime', () => ({ getRuntimeValue: vi.fn() }));
vi.mock('./browser-column-permissions', () => ({
  getHiddenColumnsForRole: vi.fn(() => []),
  pickEffectiveRole: vi.fn(() => 'admin'),
}));
vi.mock('./case-code', () => ({ allocateCaseCode: vi.fn().mockResolvedValue(null) }));
vi.mock('./beneficiary-status.service', () => ({ setBeneficiaryStatus: vi.fn().mockResolvedValue({}) }));

import {
  exportBeneficiariesService,
  restoreBeneficiaryService,
  bulkBeneficiaryService,
} from './beneficiary.service';

const qcInvalidate = vi.fn().mockResolvedValue(undefined);
const benefCount = vi.fn();
const benefUpdateMany = vi.fn().mockResolvedValue({ count: 0 });

const ctx = {
  prisma: {
    beneficiary: {
      count: (...a: unknown[]) => benefCount(...a),
      updateMany: (...a: unknown[]) => benefUpdateMany(...a),
    },
  },
  qc: { invalidate: qcInvalidate },
  logger: { info: vi.fn(), warn: vi.fn() },
  user: { id: 'u1', roles: ['admin'], officeIds: ['o1'] },
} as unknown as RequestContext;

const row = (over: Partial<repo.BeneficiaryRow> = {}): repo.BeneficiaryRow =>
  ({
    id: 'b1',
    firstName: 'Ana',
    lastName: 'Ruiz',
    email: 'ana@test.com',
    username: 'ana',
    status: 'active',
    genderCt: 'M',
    gradeLevel: 'G1',
    birthDate: new Date('2010-05-05T00:00:00Z'),
    office: { name: 'HQ' },
    tags: ['vip', 'new'],
    createdAt: new Date('2026-01-01T00:00:00Z'),
    ...over,
  }) as unknown as repo.BeneficiaryRow;

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(acl.enforce).mockResolvedValue(true);
  vi.mocked(colPerms.getHiddenColumnsForRole).mockReturnValue([]);
  vi.mocked(colPerms.pickEffectiveRole).mockReturnValue('admin');
});

describe('exportBeneficiariesService', () => {
  it('throws ForbiddenError when read denied', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(exportBeneficiariesService(ctx, {} as never)).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('resolves catalog labels, walks all pages, and returns columns + rows', async () => {
    vi.mocked(catalogRepo.findCatalogByCode).mockResolvedValue({ id: 'cat-1' } as never);
    vi.mocked(catalogRepo.findItemsByCatalog).mockResolvedValue([
      { code: 'M', label: 'Male', labelTranslations: { en: 'Male' } },
      { code: 'G1', label: 'Grade 1', labelTranslations: null },
    ] as never);
    vi.mocked(runtime.getRuntimeValue).mockResolvedValue(50_000 as never);
    vi.mocked(repo.listBeneficiaries)
      .mockResolvedValueOnce({ rows: [row()], nextCursor: 'c1', total: 2 } as never)
      .mockResolvedValueOnce({ rows: [row({ id: 'b2' })], nextCursor: undefined, total: 2 } as never);

    const out = await exportBeneficiariesService(ctx, { locale: 'en' } as never);
    expect(out.rows).toHaveLength(2);
    expect(out.capped).toBe(false);
    // every column kept (no hidden columns), label resolution wired
    const nameCol = out.columns.find((c) => c.key === 'firstName');
    expect(nameCol?.value(row())).toBe('Ana Ruiz');
    const genderCol = out.columns.find((c) => c.key === 'genderCt');
    expect(genderCol?.value(row())).toBe('Male');
  });

  it('drops columns hidden by the caller column ACL', async () => {
    vi.mocked(colPerms.getHiddenColumnsForRole).mockReturnValue(['email']);
    vi.mocked(catalogRepo.findCatalogByCode).mockResolvedValue(null);
    vi.mocked(runtime.getRuntimeValue).mockResolvedValue(50_000 as never);
    vi.mocked(repo.listBeneficiaries).mockResolvedValue({ rows: [], nextCursor: undefined, total: 0 } as never);

    const out = await exportBeneficiariesService(ctx, {} as never);
    expect(out.columns.find((c) => c.key === 'email')).toBeUndefined();
  });
});

describe('restoreBeneficiaryService', () => {
  it('throws ForbiddenError when delete is denied', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(restoreBeneficiaryService(ctx, 'b1')).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('throws NotFoundError when the (trashed) target is out of scope', async () => {
    vi.mocked(repo.findBeneficiaryById).mockResolvedValue(null);
    await expect(restoreBeneficiaryService(ctx, 'b1')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('restores and invalidates cache when found', async () => {
    vi.mocked(repo.findBeneficiaryById).mockResolvedValue(row());
    await restoreBeneficiaryService(ctx, 'b1');
    expect(repo.findBeneficiaryById).toHaveBeenCalledWith(
      ctx.prisma,
      'b1',
      expect.objectContaining({ includeDeleted: true }),
    );
    expect(repo.restoreBeneficiary).toHaveBeenCalledWith(ctx.prisma, 'b1');
    expect(qcInvalidate).toHaveBeenCalledWith('beneficiary');
  });
});

describe('bulkBeneficiaryService', () => {
  const roles = ['editor'];

  it('throws ForbiddenError when write denied', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(
      bulkBeneficiaryService(ctx, roles, { type: 'delete', ids: ['b1'] } as never),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('denies the whole batch when any id is outside the caller offices', async () => {
    // write allowed, admin denied → office-scoped; one record out of scope
    vi.mocked(acl.enforce).mockImplementation((_r, _res, action) => Promise.resolve(action === 'write'));
    benefCount.mockResolvedValue(1);
    await expect(
      bulkBeneficiaryService(ctx, roles, { type: 'delete', ids: ['b1', 'b2'] } as never),
    ).rejects.toMatchObject({ constructor: ForbiddenError, code: 'bulk_office_mismatch' });
  });

  it('soft-deletes the batch (admin: no office check)', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true); // write + admin both pass
    const out = await bulkBeneficiaryService(ctx, roles, { type: 'delete', ids: ['b1', 'b2'] } as never);
    expect(benefCount).not.toHaveBeenCalled();
    expect(benefUpdateMany).toHaveBeenCalledWith({
      where: { id: { in: ['b1', 'b2'] }, softDelete: false },
      data: { softDelete: true },
    });
    expect(out).toEqual({ affected: 2 });
  });

  it('assigns an office to the batch', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    await bulkBeneficiaryService(ctx, roles, { type: 'assign_office', ids: ['b1'], officeId: 'o9' } as never);
    expect(benefUpdateMany).toHaveBeenCalledWith({ where: { id: { in: ['b1'] } }, data: { officeId: 'o9' } });
  });

  it('updates status across the batch', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    await bulkBeneficiaryService(ctx, roles, { type: 'update_status', ids: ['b1'], status: 'inactive' } as never);
    expect(benefUpdateMany).toHaveBeenCalledWith({ where: { id: { in: ['b1'] } }, data: { status: 'inactive' } });
  });
});
