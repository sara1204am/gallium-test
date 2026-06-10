import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as acl from '../auth/acl';

vi.mock('../auth/acl', () => ({ enforce: vi.fn() }));
vi.mock('../repositories/office.repository', () => ({
  getOfficeIdsWithDescendants: vi.fn((_p: unknown, ids: string[]) => Promise.resolve(ids)),
}));
vi.mock('../repositories/beneficiary.repository', () => ({
  findBeneficiaryById: vi.fn(),
}));

import { findBeneficiaryById } from '../repositories/beneficiary.repository';
import { listBeneficiaryHistory } from './beneficiary-history.service';
import { NotFoundError } from '../http/errors';

function makePrisma() {
  return {
    beneficiary_note: { findMany: vi.fn().mockResolvedValue([{ id: 'note-1' }]) },
    dms: { findMany: vi.fn().mockResolvedValue([{ id: 'doc-1' }]) },
    alert: { findMany: vi.fn().mockResolvedValue([]) },
    beneficiary_form_assignment: { findMany: vi.fn().mockResolvedValue([{ id: 'asg-1' }]) },
    entity_audit_log: { findMany: vi.fn() },
    user: { findMany: vi.fn().mockResolvedValue([{ id: 'u1', firstName: 'Mara', lastName: 'Bauer' }]) },
  };
}

function makeCtx(prisma: ReturnType<typeof makePrisma>) {
  return {
    requestId: 'test', ip: '127.0.0.1', prisma, prismaReplica: null, redis: {} as never,
    qc: {} as never, logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } as never,
    user: { id: 'u1', email: 'e@e.com', roles: ['editor'], officeIds: ['o1'] },
  };
}

function auditRow(id: string, model: string, op: string, userId: string | null) {
  return { id, model, entityId: 'x', operation: op, userId, diffJson: { data: {} }, createdAt: new Date('2026-06-10T10:00:00Z') };
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(acl.enforce).mockResolvedValue(true);
  vi.mocked(findBeneficiaryById).mockResolvedValue({ id: 'b1', officeId: 'o1' } as never);
});

describe('beneficiary-history.service', () => {
  it('UNIONs the beneficiary + non-empty sub-entity sets and resolves the actor name', async () => {
    const prisma = makePrisma();
    prisma.entity_audit_log.findMany.mockResolvedValue([auditRow('log-1', 'dms', 'create', 'u1')]);
    const out = await listBeneficiaryHistory(makeCtx(prisma) as never, 'b1', { limit: 30 });

    // empty `alert` set is skipped; the other three + beneficiary are present.
    const where = prisma.entity_audit_log.findMany.mock.calls[0]?.[0]?.where;
    expect(where.OR).toEqual([
      { model: 'beneficiary', entityId: 'b1' },
      { model: 'beneficiary_note', entityId: { in: ['note-1'] } },
      { model: 'dms', entityId: { in: ['doc-1'] } },
      { model: 'beneficiary_form_assignment', entityId: { in: ['asg-1'] } },
    ]);
    expect(out.rows[0]?.actor).toEqual({ id: 'u1', name: 'Mara Bauer' });
    expect(out.nextCursor).toBeNull();
  });

  it('returns a nextCursor when more than `limit` rows exist', async () => {
    const prisma = makePrisma();
    prisma.entity_audit_log.findMany.mockResolvedValue([
      auditRow('log-1', 'beneficiary', 'update', 'u1'),
      auditRow('log-2', 'beneficiary', 'update', null),
    ]);
    const out = await listBeneficiaryHistory(makeCtx(prisma) as never, 'b1', { limit: 1 });
    expect(out.rows).toHaveLength(1);
    expect(out.nextCursor).toBe('log-1');
    expect(out.rows[0]?.actor).toEqual({ id: 'u1', name: 'Mara Bauer' });
  });

  it('404s a cross-tenant beneficiary id', async () => {
    vi.mocked(findBeneficiaryById).mockResolvedValue(null);
    await expect(listBeneficiaryHistory(makeCtx(makePrisma()) as never, 'bX')).rejects.toBeInstanceOf(NotFoundError);
  });
});
