// REG-004 — dms apply (op + deferred file upload).
//
// A `dms` (document) row is created with `parseStatus='PENDING_UPLOAD'`: the
// metadata syncs immediately, the file bytes are PUT to MinIO out-of-band by the
// upload worker (F5) against a presigned key. The reconciliation worker
// (`dms-attachment.service.ts`) later flips the row to `UPLOADED` once the
// object lands. The cascade `parent_not_found` gate (beneficiary) runs in
// `sync.service.applyOp` before this function.
//
// Schema reality (trusted over the phase doc): the `dms` table has no
// `beneficiaryId`/`fileKey`/`version` columns. The beneficiary link is the
// polymorphic `model`/`modelId` pair, the storage key is `filePath`, and there
// is no optimistic-lock column (so the sync `version` is a constant 1).
import type { OpOutcome, SyncEntityApply, SyncOp } from './sync-apply-types';
import { recordOp } from '../repositories/sync.repository';
import type { Prisma } from '@prisma/client';

export const DMS_MODEL = 'beneficiary';
export const DMS_PENDING_UPLOAD = 'PENDING_UPLOAD';
export const DMS_UPLOADED = 'UPLOADED';

export const applyDmsOp: SyncEntityApply = async (_ctx, deps, op, tx) => {
  if (op.kind === 'create') return applyCreate(deps.authorId, op, tx);
  if (op.kind === 'update') return applyUpdate(deps.authorId, op, tx);
  return applyDelete(deps.authorId, op, tx);
};

async function applyCreate(
  authorId: string,
  op: SyncOp,
  tx: Prisma.TransactionClient,
): Promise<OpOutcome> {
  const existing = await tx.dms.findUnique({ where: { id: op.entityId }, select: { id: true } });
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
  const fileName = (op.fields.fileName as string | undefined) ?? '';
  const fileKey = (op.fields.fileKey as string | undefined) ?? '';
  if (!beneficiaryId || !fileName || !fileKey) {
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

  const fileSize = op.fields.fileSize == null ? null : Number(op.fields.fileSize);
  await tx.dms.create({
    data: {
      id: op.entityId,
      userId: authorId,
      model: DMS_MODEL,
      modelId: beneficiaryId,
      name: fileName,
      fileName,
      filePath: fileKey,
      fileMime: (op.fields.fileMime as string | undefined) ?? null,
      fileSize: fileSize as unknown as Prisma.Decimal | null,
      // Metadata synced; bytes land later → PENDING_UPLOAD until reconciled.
      parseStatus: DMS_PENDING_UPLOAD,
      officeId: (op.fields.officeId as string | undefined) ?? null,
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
  const current = await tx.dms.findUnique({ where: { id: op.entityId }, select: { id: true, softDelete: true } });
  if (!current || current.softDelete) {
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
  const data: Prisma.dmsUpdateInput = {};
  if (op.fields.fileName !== undefined) {
    data.fileName = (op.fields.fileName as string | null) ?? '';
    data.name = (op.fields.fileName as string | null) ?? '';
  }
  if (op.fields.fileMime !== undefined) data.fileMime = (op.fields.fileMime as string | null) ?? null;
  if (op.fields.parseStatus !== undefined) data.parseStatus = (op.fields.parseStatus as string | null) ?? null;
  await tx.dms.update({ where: { id: op.entityId }, data });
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
  const current = await tx.dms.findUnique({ where: { id: op.entityId }, select: { id: true } });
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
  await tx.dms.update({ where: { id: op.entityId }, data: { softDelete: true } });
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
