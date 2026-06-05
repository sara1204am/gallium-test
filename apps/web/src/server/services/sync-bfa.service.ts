// REG-003 — beneficiaryFormAssignment apply.
//
// A per-subject form assignment (distinct from the marketplace scope-level
// assignment). The parent (`beneficiary`) cascade gate runs in
// `sync.service.applyOp` before this function: an op whose parent is missing or
// soft-deleted is dropped with `parent_not_found` and never reaches here.
//
// Schema reality (trusted over the phase doc): `beneficiary_form_assignment`
// has no `version`/`officeId`/`softDelete` columns. Status changes are simple
// last-writer-wins updates; delete is a hard delete (the row has no soft-delete
// flag and an un-assignment removes the link).
import type { OpOutcome, SyncEntityApply, SyncOp } from './sync-apply-types';
import { recordOp } from '../repositories/sync.repository';
import type { Prisma } from '@prisma/client';

export const applyBFAOp: SyncEntityApply = async (_ctx, deps, op, tx) => {
  if (op.kind === 'create') return applyCreate(deps.authorId, op, tx);
  if (op.kind === 'update') return applyUpdate(deps.authorId, op, tx);
  return applyDelete(deps.authorId, op, tx);
};

async function applyCreate(
  authorId: string,
  op: SyncOp,
  tx: Prisma.TransactionClient,
): Promise<OpOutcome> {
  const existing = await tx.beneficiary_form_assignment.findUnique({ where: { id: op.entityId } });
  if (existing) {
    await recordOp(tx, {
      opId: op.opId,
      entityType: op.entityType,
      entityId: op.entityId,
      kind: 'create',
      authorId,
      deviceId: op.deviceId ?? null,
      result: 'dropped',
      resultVersion: 1,
    });
    return { opId: op.opId, result: 'dropped', reason: 'already_applied', entityId: op.entityId };
  }

  const beneficiaryId = op.fields.beneficiaryId as string | undefined;
  const formDefinitionId = op.fields.formDefinitionId as string | undefined;
  if (!beneficiaryId || !formDefinitionId) {
    await recordOp(tx, {
      opId: op.opId,
      entityType: op.entityType,
      entityId: op.entityId,
      kind: 'create',
      authorId,
      deviceId: op.deviceId ?? null,
      result: 'dropped',
    });
    return { opId: op.opId, result: 'dropped', reason: 'entity_not_found', entityId: op.entityId };
  }

  await tx.beneficiary_form_assignment.create({
    data: {
      id: op.entityId,
      beneficiaryId,
      formDefinitionId,
      status: (op.fields.status as string | undefined) ?? 'pending',
      assignedBy: authorId,
      ...(op.fields.assignedAt
        ? { assignedAt: new Date(op.fields.assignedAt as string | number) }
        : {}),
    },
  });
  await recordOp(tx, {
    opId: op.opId,
    entityType: op.entityType,
    entityId: op.entityId,
    kind: 'create',
    authorId,
    deviceId: op.deviceId ?? null,
    result: 'applied',
    resultVersion: 1,
  });
  return { opId: op.opId, result: 'applied', version: 1, entityId: op.entityId };
}

async function applyUpdate(
  authorId: string,
  op: SyncOp,
  tx: Prisma.TransactionClient,
): Promise<OpOutcome> {
  const current = await tx.beneficiary_form_assignment.findUnique({ where: { id: op.entityId } });
  if (!current) {
    await recordOp(tx, {
      opId: op.opId,
      entityType: op.entityType,
      entityId: op.entityId,
      kind: 'update',
      authorId,
      deviceId: op.deviceId ?? null,
      result: 'dropped',
    });
    return { opId: op.opId, result: 'dropped', reason: 'not_found', entityId: op.entityId };
  }
  const status = op.fields.status as string | undefined;
  await tx.beneficiary_form_assignment.update({
    where: { id: op.entityId },
    data: {
      ...(status ? { status } : {}),
      ...(status === 'completed' ? { completedAt: new Date() } : {}),
    },
  });
  await recordOp(tx, {
    opId: op.opId,
    entityType: op.entityType,
    entityId: op.entityId,
    kind: 'update',
    authorId,
    deviceId: op.deviceId ?? null,
    result: 'applied',
    resultVersion: 1,
  });
  return { opId: op.opId, result: 'applied', version: 1, entityId: op.entityId };
}

async function applyDelete(
  authorId: string,
  op: SyncOp,
  tx: Prisma.TransactionClient,
): Promise<OpOutcome> {
  const current = await tx.beneficiary_form_assignment.findUnique({ where: { id: op.entityId } });
  if (!current) {
    await recordOp(tx, {
      opId: op.opId,
      entityType: op.entityType,
      entityId: op.entityId,
      kind: 'delete',
      authorId,
      deviceId: op.deviceId ?? null,
      result: 'dropped',
    });
    return { opId: op.opId, result: 'dropped', reason: 'not_found', entityId: op.entityId };
  }
  await tx.beneficiary_form_assignment.delete({ where: { id: op.entityId } });
  await recordOp(tx, {
    opId: op.opId,
    entityType: op.entityType,
    entityId: op.entityId,
    kind: 'delete',
    authorId,
    deviceId: op.deviceId ?? null,
    result: 'applied',
    resultVersion: 1,
  });
  return { opId: op.opId, result: 'applied', version: 1, entityId: op.entityId };
}
