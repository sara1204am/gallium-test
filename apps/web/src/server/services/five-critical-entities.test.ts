// SYN-006 — cascade `parent_not_found` drop for child entities.
//
// A formResponse (or other child) op whose parent beneficiary is missing or
// soft-deleted on the server is dropped with reason `parent_not_found` and an
// `op_dead_due_to_parent` telemetry row is written. When the parent exists, the
// op falls through to the normal apply path (still NotImplemented in F2 — F6
// wires the apply body).
import { describe, expect, it, vi } from 'vitest';
import type { RequestContext } from '../http/context';
import { NotImplementedError } from '../http/errors';
import { applyOp, type SyncOp } from './sync.service';

interface MockTx {
  sync_op_log: { create: ReturnType<typeof vi.fn> };
  sync_telemetry_event: { create: ReturnType<typeof vi.fn> };
}

function makeCtx(parent: { softDelete: boolean } | null) {
  const tx: MockTx = {
    sync_op_log: { create: vi.fn().mockResolvedValue({}) },
    sync_telemetry_event: { create: vi.fn().mockResolvedValue({}) },
  };
  const prisma = {
    sync_op_log: { findUnique: vi.fn().mockResolvedValue(null) },
    beneficiary: { findUnique: vi.fn().mockResolvedValue(parent) },
    $transaction: vi.fn(async (fn: (t: MockTx) => unknown) => fn(tx)),
  };
  return { ctx: { prisma } as unknown as RequestContext, prisma, tx };
}

const deps = { authorId: 'u1', roles: [], officeIds: ['*'] };

function childOp(overrides: Partial<SyncOp> = {}): SyncOp {
  return {
    opId: 'op-aaaaaaaa',
    entityType: 'formResponse',
    entityId: 'fr-1',
    kind: 'create',
    fields: { beneficiaryId: 'ben-missing', formDefinitionId: 'fd-1', values: {} },
    baseVersion: null,
    authorId: 'u1',
    authoredAt: 1_700_000_000_000,
    ...overrides,
  };
}

describe('SYN-006 parent_not_found', () => {
  it('drops a formResponse whose parent beneficiary does not exist', async () => {
    const { ctx, prisma, tx } = makeCtx(null);
    const outcome = await applyOp(ctx, deps, childOp());
    expect(outcome).toMatchObject({ result: 'dropped', reason: 'parent_not_found', entityId: 'fr-1' });
    expect(prisma.beneficiary.findUnique).toHaveBeenCalledWith({
      where: { id: 'ben-missing' },
      select: { softDelete: true },
    });
    expect(tx.sync_op_log.create).toHaveBeenCalledTimes(1);
    // SYN-007 — the metric event is recorded.
    expect(tx.sync_telemetry_event.create).toHaveBeenCalledTimes(1);
    const eventArg = tx.sync_telemetry_event.create.mock.calls[0]?.[0] as { data: unknown };
    expect(eventArg.data).toMatchObject({
      event: 'op_dead_due_to_parent',
      entityType: 'formResponse',
    });
  });

  it('drops a formResponse whose parent beneficiary is soft-deleted', async () => {
    const { ctx } = makeCtx({ softDelete: true });
    const outcome = await applyOp(ctx, deps, childOp());
    expect(outcome).toMatchObject({ result: 'dropped', reason: 'parent_not_found' });
  });

  it('falls through to normal apply when the parent IS present', async () => {
    // Parent exists → no parent_not_found drop. formResponse apply is not wired
    // until F6, so the implemented-gate raises NotImplementedError (REG-002).
    const { ctx } = makeCtx({ softDelete: false });
    const promise = applyOp(ctx, deps, childOp());
    await expect(promise).rejects.toBeInstanceOf(NotImplementedError);
    await expect(promise).rejects.toMatchObject({
      details: { message: expect.stringContaining('REG-002') },
    });
  });

  it('does not run the parent check for a delete op', async () => {
    const { ctx, prisma } = makeCtx(null);
    // A delete has no parent gate; formResponse delete hits the implemented gate.
    const promise = applyOp(ctx, deps, childOp({ kind: 'delete', fields: {} }));
    await expect(promise).rejects.toBeInstanceOf(NotImplementedError);
    expect(prisma.beneficiary.findUnique).not.toHaveBeenCalled();
  });

  it('beneficiary (no parent config) is unaffected', async () => {
    const { ctx, prisma } = makeCtx({ softDelete: false });
    // A beneficiary create with no existing row applies; we only assert the
    // parent lookup never runs for a parent-less entity.
    prisma.beneficiary.findUnique = vi.fn().mockResolvedValue(null);
    await applyOp(ctx, deps, {
      opId: 'op-bbbbbbbb',
      entityType: 'beneficiary',
      entityId: 'ben-2',
      kind: 'create',
      fields: { firstName: 'Ana', officeId: 'o1' },
      baseVersion: null,
      authorId: 'u1',
      authoredAt: 1_700_000_000_000,
    }).catch(() => {
      /* DB mock is partial; we only care the parent gate was skipped */
    });
    // For beneficiary, findUnique is the PK-collision check (where: {id}), never
    // the parent gate (which uses select: { softDelete: true }).
    const calledWithParentSelect = prisma.beneficiary.findUnique.mock.calls.some(
      (c) => c[0]?.select?.softDelete === true,
    );
    expect(calledWithParentSelect).toBe(false);
  });
});
