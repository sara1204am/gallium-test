import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as acl from '../auth/acl';
import * as scope from '../auth/office-scope';
import type { RequestContext } from '../http/context';
import { ForbiddenError } from '../http/errors';

vi.mock('../auth/acl', () => ({ enforce: vi.fn() }));
vi.mock('../auth/office-scope', () => ({ resolveOfficeScope: vi.fn() }));

import { searchBeneficiariesService } from './beneficiary-search.service';

interface FindManyArg {
  where: {
    softDelete: boolean;
    officeId?: { in: string[] };
    OR: Array<Record<string, { contains: string; mode: string }>>;
  };
  take: number;
}
const findMany = vi.fn();
const firstArg = (): FindManyArg => findMany.mock.calls[0]![0] as FindManyArg;
const ctx = {
  prisma: { beneficiary: { findMany: (...a: unknown[]) => findMany(...a) } },
  user: { id: 'u1', roles: ['viewer'], officeIds: ['o1'] },
} as unknown as RequestContext;

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(acl.enforce).mockResolvedValue(true);
  findMany.mockResolvedValue([{ id: 'b1', firstName: 'Ana', lastName: 'Ruiz', email: 'a@a.com', officeId: 'o1' }]);
});

describe('searchBeneficiariesService', () => {
  it('throws ForbiddenError when read denied', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(searchBeneficiariesService(ctx, 'an', 10)).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('applies the office filter for a scoped caller', async () => {
    vi.mocked(scope.resolveOfficeScope).mockResolvedValue(['o1', 'o2']);
    const out = await searchBeneficiariesService(ctx, 'an', 5);
    const arg = firstArg();
    expect(arg.where.officeId).toEqual({ in: ['o1', 'o2'] });
    expect(arg.where.softDelete).toBe(false);
    expect(arg.take).toBe(5);
    expect(out).toHaveLength(1);
  });

  it('omits the office filter for an admin (undefined scope)', async () => {
    vi.mocked(scope.resolveOfficeScope).mockResolvedValue(undefined);
    await searchBeneficiariesService(ctx, 'an', 10);
    expect(firstArg().where).not.toHaveProperty('officeId');
  });

  it('builds an OR query across the four searchable columns', async () => {
    vi.mocked(scope.resolveOfficeScope).mockResolvedValue(['o1']);
    await searchBeneficiariesService(ctx, 'ruiz', 10);
    const or = firstArg().where.OR;
    expect(or).toHaveLength(4);
    expect(or).toEqual([
      { firstName: { contains: 'ruiz', mode: 'insensitive' } },
      { lastName: { contains: 'ruiz', mode: 'insensitive' } },
      { email: { contains: 'ruiz', mode: 'insensitive' } },
      { username: { contains: 'ruiz', mode: 'insensitive' } },
    ]);
  });
});
