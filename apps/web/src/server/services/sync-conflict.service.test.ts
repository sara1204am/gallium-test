// CONFL-001 — sync conflict resolution service.
//
// `pnpm --filter @ga10/web test conflict` matches this file. Covers ownership,
// idempotency, and the audit-log write (operation='sync.conflict.resolve').
import { describe, expect, it, vi } from 'vitest';
import type { RequestContext } from '../http/context';
import { ForbiddenError, NotFoundError } from '../http/errors';
import { AUDIT_OP_CONFLICT_RESOLVE, resolveConflictService } from './sync-conflict.service';

interface ConflictRow {
  id: string;
  opId: string;
  entityType: string;
  entityId: string;
  field: string;
  authorId: string;
  resolvedAt: Date | null;
  resolution: string | null;
}

function makeCtx(conflict: ConflictRow | null) {
  const findUnique = vi.fn().mockResolvedValue(conflict);
  const conflictUpdate = vi.fn().mockResolvedValue({});
  const auditCreate = vi.fn().mockResolvedValue({});
  const tx = {
    sync_conflict: { update: conflictUpdate },
    entity_audit_log: { create: auditCreate },
  };
  const $transaction = vi.fn(async (fn: (t: typeof tx) => Promise<unknown>) => fn(tx));
  const prisma = {
    sync_conflict: { findUnique },
    $transaction,
  };
  const ctx = { prisma } as unknown as RequestContext;
  return { ctx, findUnique, conflictUpdate, auditCreate, $transaction };
}

const base: ConflictRow = {
  id: 'c1',
  opId: 'op1',
  entityType: 'beneficiary',
  entityId: 'b1',
  field: 'name',
  authorId: 'u1',
  resolvedAt: null,
  resolution: null,
};

describe('resolveConflictService (CONFL-001)', () => {
  it('resolves an owned conflict and writes an entity_audit_log row', async () => {
    const { ctx, conflictUpdate, auditCreate } = makeCtx({ ...base });

    const res = await resolveConflictService(ctx, 'c1', 'u1', 'kept_current');

    expect(res.alreadyResolved).toBe(false);
    expect(res.conflict.resolution).toBe('kept_current');
    expect(conflictUpdate).toHaveBeenCalledWith({
      where: { id: 'c1' },
      data: { resolvedAt: expect.any(Date), resolution: 'kept_current' },
    });
    const auditArg = auditCreate.mock.calls[0]?.[0] as {
      data: { operation: string; model: string; entityId: string; userId: string };
    };
    expect(auditArg.data.operation).toBe(AUDIT_OP_CONFLICT_RESOLVE);
    expect(auditArg.data.operation).toBe('sync.conflict.resolve');
    expect(auditArg.data.model).toBe('beneficiary');
    expect(auditArg.data.entityId).toBe('b1');
    expect(auditArg.data.userId).toBe('u1');
  });

  it('is idempotent: re-resolving returns alreadyResolved:true and writes no audit row', async () => {
    const resolvedAt = new Date('2026-06-01T00:00:00Z');
    const { ctx, auditCreate, $transaction } = makeCtx({
      ...base,
      resolvedAt,
      resolution: 'kept_current',
    });

    const res = await resolveConflictService(ctx, 'c1', 'u1', 'accepted_proposed');

    expect(res.alreadyResolved).toBe(true);
    expect(res.conflict.resolution).toBe('kept_current');
    expect($transaction).not.toHaveBeenCalled();
    expect(auditCreate).not.toHaveBeenCalled();
  });

  it('throws NotFoundError when the conflict does not exist', async () => {
    const { ctx } = makeCtx(null);
    await expect(resolveConflictService(ctx, 'missing', 'u1', 'dropped')).rejects.toBeInstanceOf(
      NotFoundError,
    );
  });

  it('throws ForbiddenError when the caller is not the author', async () => {
    const { ctx } = makeCtx({ ...base, authorId: 'other' });
    await expect(resolveConflictService(ctx, 'c1', 'u1', 'dropped')).rejects.toBeInstanceOf(
      ForbiddenError,
    );
  });
});
