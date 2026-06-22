import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as acl from '../auth/acl';
import * as repo from '../repositories/beneficiary.repository';

vi.mock('../auth/acl', () => ({ enforce: vi.fn() }));

// office-scope's descendant expansion — passthrough (no descendants in fixtures).
vi.mock('../repositories/office.repository', () => ({
  getOfficeIdsWithDescendants: vi.fn((_p: unknown, ids: string[]) => Promise.resolve(ids)),
}));

vi.mock('../repositories/beneficiary.repository', () => ({
  listBeneficiaries: vi.fn(),
  findBeneficiaryById: vi.fn(),
  createBeneficiary: vi.fn(),
  updateBeneficiary: vi.fn(),
  checkEmailExists: vi.fn(),
  checkUsernameExists: vi.fn(),
}));

vi.mock('./case-code', () => ({
  allocateCaseCode: vi.fn().mockResolvedValue(null),
}));

vi.mock('./beneficiary-status.service', () => ({
  setBeneficiaryStatus: vi.fn().mockResolvedValue({}),
}));

import {
  listBeneficiariesService,
  getBeneficiaryService,
  createBeneficiaryService,
  updateBeneficiaryService,
  deleteBeneficiaryService,
} from './beneficiary.service';
import { setBeneficiaryStatus } from './beneficiary-status.service';
import { ConflictError, ForbiddenError, NotFoundError } from '../http/errors';

const ctx = {
  requestId: 'test-req',
  ip: '127.0.0.1',
  prisma: {} as never,
  prismaReplica: null,
  redis: {} as never,
  qc: {
    key: vi.fn((m: string) => `qc:${m}`),
    wrap: vi.fn((_k: string, _ttl: number, fn: () => Promise<unknown>) => fn()),
    invalidate: vi.fn().mockResolvedValue(undefined),
  } as never,
  logger: { info: vi.fn(), error: vi.fn(), child: () => ({ info: vi.fn(), error: vi.fn() }) } as never,
  user: { id: 'u1', email: 'e@e.com', roles: ['viewer'], officeIds: ['o1'] },
};

const fakeRow = {
  id: 'b1',
  firstName: 'Ana',
  lastName: 'Ruiz',
  email: 'ana@test.com',
  username: 'ana',
  status: 'active',
  softDelete: false,
  createdAt: new Date(),
  officeId: 'o1',
  office: null,
  genderCt: null,
  gradeLevel: null,
  cityCt: null,
  teacherCt: null,
  birthDate: null,
  photo: null,
  objectField: null,
} as unknown as import('../repositories/beneficiary.repository').BeneficiaryRow;

beforeEach(() => {
  vi.mocked(acl.enforce).mockReset();
  vi.mocked(repo.listBeneficiaries).mockReset();
  vi.mocked(repo.findBeneficiaryById).mockReset();
  vi.mocked(repo.createBeneficiary).mockReset();
  vi.mocked(repo.updateBeneficiary).mockReset();
  vi.mocked(setBeneficiaryStatus).mockReset();
  vi.mocked(setBeneficiaryStatus).mockResolvedValue({} as never);
  vi.mocked(repo.checkEmailExists).mockReset();
  vi.mocked(repo.checkUsernameExists).mockReset();
});

describe('beneficiary.service — Casbin enforcement', () => {
  describe('listBeneficiariesService', () => {
    it('throws ForbiddenError when read is denied', async () => {
      vi.mocked(acl.enforce).mockResolvedValue(false);
      await expect(listBeneficiariesService(ctx, { limit: 25 })).rejects.toMatchObject({
        constructor: ForbiddenError,
        code: 'beneficiary_read_denied',
      });
    });

    it('returns items when read is allowed', async () => {
      vi.mocked(acl.enforce).mockResolvedValue(true);
      vi.mocked(repo.listBeneficiaries).mockResolvedValue({ rows: [], nextCursor: undefined, total: 0 });
      const result = await listBeneficiariesService(ctx, { limit: 25 });
      expect(result.rows).toEqual([]);
    });
  });

  describe('getBeneficiaryService', () => {
    it('throws ForbiddenError when read is denied', async () => {
      vi.mocked(acl.enforce).mockResolvedValue(false);
      await expect(getBeneficiaryService(ctx, 'b1')).rejects.toMatchObject({
        constructor: ForbiddenError,
        code: 'beneficiary_read_denied',
      });
    });

    it('throws NotFoundError when beneficiary does not exist', async () => {
      vi.mocked(acl.enforce).mockResolvedValue(true);
      vi.mocked(repo.findBeneficiaryById).mockResolvedValue(null);
      await expect(getBeneficiaryService(ctx, 'missing')).rejects.toBeInstanceOf(NotFoundError);
    });

    it('returns row when found and permitted', async () => {
      vi.mocked(acl.enforce).mockResolvedValue(true);
      vi.mocked(repo.findBeneficiaryById).mockResolvedValue(fakeRow);
      await expect(getBeneficiaryService(ctx, 'b1')).resolves.toMatchObject({ id: 'b1' });
    });
  });

  describe('createBeneficiaryService', () => {
    const input = {
      firstName: 'Ana', lastName: 'Ruiz', email: 'ana@test.com',
      username: 'ana', password: 'Admin123!',
    };

    it('throws ForbiddenError when write is denied', async () => {
      vi.mocked(acl.enforce).mockResolvedValue(false);
      await expect(createBeneficiaryService(ctx, input)).rejects.toMatchObject({
        constructor: ForbiddenError,
        code: 'beneficiary_write_denied',
      });
    });

    it('throws ConflictError when email is taken', async () => {
      vi.mocked(acl.enforce).mockResolvedValue(true);
      vi.mocked(repo.checkEmailExists).mockResolvedValue(true);
      await expect(createBeneficiaryService(ctx, input)).rejects.toMatchObject({
        constructor: ConflictError,
        code: 'email_taken',
      });
    });

    it('throws ConflictError when username is taken', async () => {
      vi.mocked(acl.enforce).mockResolvedValue(true);
      vi.mocked(repo.checkEmailExists).mockResolvedValue(false);
      vi.mocked(repo.checkUsernameExists).mockResolvedValue(true);
      await expect(createBeneficiaryService(ctx, input)).rejects.toMatchObject({
        constructor: ConflictError,
        code: 'username_taken',
      });
    });

    it('creates and returns the row when valid', async () => {
      vi.mocked(acl.enforce).mockResolvedValue(true);
      vi.mocked(repo.checkEmailExists).mockResolvedValue(false);
      vi.mocked(repo.checkUsernameExists).mockResolvedValue(false);
      vi.mocked(repo.createBeneficiary).mockResolvedValue(fakeRow);
      // createBeneficiaryService wraps the insert in a $transaction; provide one.
      const txClient = {} as never;
      (ctx.prisma as Record<string, unknown>).$transaction = vi.fn(
        async (fn: (tx: unknown) => Promise<unknown>) => fn(txClient),
      );
      await expect(createBeneficiaryService(ctx, input)).resolves.toMatchObject({ id: 'b1' });
      delete (ctx.prisma as Record<string, unknown>).$transaction;
    });
  });

  describe('updateBeneficiaryService', () => {
    it('throws ForbiddenError when write is denied', async () => {
      vi.mocked(acl.enforce).mockResolvedValue(false);
      await expect(updateBeneficiaryService(ctx, 'b1', {})).rejects.toMatchObject({
        constructor: ForbiddenError,
        code: 'beneficiary_write_denied',
      });
    });

    it('throws NotFoundError when beneficiary does not exist', async () => {
      vi.mocked(acl.enforce).mockResolvedValue(true);
      vi.mocked(repo.findBeneficiaryById).mockResolvedValue(null);
      await expect(updateBeneficiaryService(ctx, 'missing', {})).rejects.toBeInstanceOf(NotFoundError);
    });
  });

  describe('deleteBeneficiaryService', () => {
    it('throws ForbiddenError when delete is denied', async () => {
      vi.mocked(acl.enforce).mockResolvedValue(false);
      await expect(deleteBeneficiaryService(ctx, 'b1')).rejects.toMatchObject({
        constructor: ForbiddenError,
        code: 'beneficiary_delete_denied',
      });
    });

    it('throws NotFoundError when beneficiary does not exist', async () => {
      vi.mocked(acl.enforce).mockResolvedValue(true);
      vi.mocked(repo.findBeneficiaryById).mockResolvedValue(null);
      await expect(deleteBeneficiaryService(ctx, 'missing')).rejects.toBeInstanceOf(NotFoundError);
    });

    it('soft-deletes when permitted and found', async () => {
      vi.mocked(acl.enforce).mockResolvedValue(true);
      vi.mocked(repo.findBeneficiaryById).mockResolvedValue(fakeRow);
      await expect(deleteBeneficiaryService(ctx, 'b1')).resolves.toBeUndefined();
      // CRIT-2: now goes through setBeneficiaryStatus so sessionVersion is bumped
      // and every active portal v2 JWT for this beneficiary is invalidated.
      expect(setBeneficiaryStatus).toHaveBeenCalledWith(
        {},
        'b1',
        'inactive',
        expect.objectContaining({ reason: 'beneficiary_soft_delete', softDelete: true }),
      );
    });
  });
});

// ─── Office-scope validation for assignedWorker ──────────────────────────────

describe('createBeneficiaryService — assignedWorker office scope', () => {
  const input = {
    firstName: 'Ana', lastName: 'Ruiz', email: 'new@test.com',
    username: 'newana', password: 'Admin123!',
    officeId: 'o1',
    assignedWorkerId: 'worker-1',
  };

  it('rejects when assignedWorker is not linked to the beneficiary office', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.checkEmailExists).mockResolvedValue(false);
    vi.mocked(repo.checkUsernameExists).mockResolvedValue(false);
    // user_office lookup returns null → worker not in office
    (ctx.prisma as Record<string, unknown>).user_office = {
      findFirst: vi.fn().mockResolvedValue(null),
    };
    await expect(createBeneficiaryService(ctx, input)).rejects.toMatchObject({
      code: 'assigned_worker_not_in_office',
    });
    delete (ctx.prisma as Record<string, unknown>).user_office;
  });

  it('allows when assignedWorker is linked to the beneficiary office', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(repo.checkEmailExists).mockResolvedValue(false);
    vi.mocked(repo.checkUsernameExists).mockResolvedValue(false);
    vi.mocked(repo.createBeneficiary).mockResolvedValue(fakeRow);
    const txClient = {} as never;
    (ctx.prisma as Record<string, unknown>).$transaction = vi.fn(
      async (fn: (tx: unknown) => Promise<unknown>) => fn(txClient),
    );
    // user_office lookup returns a link → worker in office
    (ctx.prisma as Record<string, unknown>).user_office = {
      findFirst: vi.fn().mockResolvedValue({ userId: 'worker-1' }),
    };
    await expect(createBeneficiaryService(ctx, input)).resolves.toMatchObject({ id: 'b1' });
    delete (ctx.prisma as Record<string, unknown>).$transaction;
    delete (ctx.prisma as Record<string, unknown>).user_office;
  });
});

describe('updateBeneficiaryService — assignedWorker office scope', () => {
  it('rejects when new assignedWorker is not in the beneficiary office', async () => {
    vi.mocked(acl.enforce).mockImplementation(
      (_roles: string[], _res: string, action: string) => Promise.resolve(action !== 'admin'),
    );
    vi.mocked(repo.findBeneficiaryById).mockResolvedValue(fakeRow); // officeId: 'o1'
    vi.mocked(repo.updateBeneficiary).mockResolvedValue(fakeRow);
    (ctx.prisma as Record<string, unknown>).user_office = {
      findFirst: vi.fn().mockResolvedValue(null), // not in office
    };
    await expect(
      updateBeneficiaryService(ctx, 'b1', { assignedWorkerId: 'outsider-worker' }),
    ).rejects.toMatchObject({ code: 'assigned_worker_not_in_office' });
    delete (ctx.prisma as Record<string, unknown>).user_office;
  });
});

// ─── Cross-tenant isolation (multitenancy) ───────────────────────────────────
//
// A user from office o1 must never resolve a beneficiary in office o2 by id.
// The repository applies the actual `officeId IN (...)` filter; here we mock it
// with `scopedFind`, which faithfully reproduces that filter, so the service's
// office-scope wiring is what is under test.

const fakeRowO2 = { ...fakeRow, id: 'b-o2', officeId: 'o2' } as typeof fakeRow;

/** Stand-in for `findBeneficiaryById` that honours the `officeIds` filter. */
function scopedFind(
  _prisma: unknown,
  id: string,
  opts?: { includeDeleted?: boolean; officeIds?: string[] },
): Promise<typeof fakeRow | null> {
  const row = id === 'b1' ? fakeRow : id === 'b-o2' ? fakeRowO2 : null;
  if (!row) return Promise.resolve(null);
  if (opts?.officeIds && !opts.officeIds.includes(row.officeId ?? '')) {
    return Promise.resolve(null);
  }
  return Promise.resolve(row);
}

/** Casbin stub: caller has the action but is NOT an office admin (scoped). */
const scopedEnforce = (_roles: string[], _resource: string, action: string) =>
  Promise.resolve(action !== 'admin');

describe('beneficiary.service — cross-tenant isolation', () => {
  it('getBeneficiaryService scopes the lookup to the caller offices', async () => {
    vi.mocked(acl.enforce).mockImplementation(scopedEnforce);
    vi.mocked(repo.findBeneficiaryById).mockImplementation(scopedFind);
    await getBeneficiaryService(ctx, 'b1');
    expect(repo.findBeneficiaryById).toHaveBeenCalledWith(
      {},
      'b1',
      expect.objectContaining({ officeIds: ['o1'] }),
    );
  });

  it('getBeneficiaryService allows a beneficiary inside the caller office', async () => {
    vi.mocked(acl.enforce).mockImplementation(scopedEnforce);
    vi.mocked(repo.findBeneficiaryById).mockImplementation(scopedFind);
    await expect(getBeneficiaryService(ctx, 'b1')).resolves.toMatchObject({ id: 'b1' });
  });

  it('getBeneficiaryService — a beneficiary in another office is 404, not an IDOR leak', async () => {
    vi.mocked(acl.enforce).mockImplementation(scopedEnforce);
    vi.mocked(repo.findBeneficiaryById).mockImplementation(scopedFind);
    await expect(getBeneficiaryService(ctx, 'b-o2')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('admin bypasses office scope (cross-office read allowed)', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true); // admin: every enforce passes
    vi.mocked(repo.findBeneficiaryById).mockImplementation(scopedFind);
    await expect(getBeneficiaryService(ctx, 'b-o2')).resolves.toMatchObject({ id: 'b-o2' });
  });

  it('updateBeneficiaryService — a target in another office is 404', async () => {
    vi.mocked(acl.enforce).mockImplementation(scopedEnforce);
    vi.mocked(repo.findBeneficiaryById).mockImplementation(scopedFind);
    await expect(updateBeneficiaryService(ctx, 'b-o2', {})).rejects.toBeInstanceOf(NotFoundError);
  });

  it('updateBeneficiaryService — blocks reassigning a beneficiary to an office outside scope', async () => {
    vi.mocked(acl.enforce).mockImplementation(scopedEnforce);
    vi.mocked(repo.findBeneficiaryById).mockImplementation(scopedFind);
    await expect(
      updateBeneficiaryService(ctx, 'b1', { officeId: 'o2' }),
    ).rejects.toMatchObject({ constructor: ForbiddenError, code: 'beneficiary_office_reassign_denied' });
  });

  it('deleteBeneficiaryService — a target in another office is 404', async () => {
    vi.mocked(acl.enforce).mockImplementation(scopedEnforce);
    vi.mocked(repo.findBeneficiaryById).mockImplementation(scopedFind);
    await expect(deleteBeneficiaryService(ctx, 'b-o2')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('listBeneficiariesService scopes to caller offices and drops a client-supplied officeId', async () => {
    vi.mocked(acl.enforce).mockImplementation(scopedEnforce);
    vi.mocked(repo.listBeneficiaries).mockResolvedValue({ rows: [], nextCursor: undefined, total: 0 });
    await listBeneficiariesService(ctx, { limit: 25, officeId: 'o2-not-mine' });
    expect(repo.listBeneficiaries).toHaveBeenCalledWith(
      {},
      expect.objectContaining({
        filters: expect.objectContaining({ officeId: undefined, officeIds: ['o1'] }),
      }),
    );
  });
});
