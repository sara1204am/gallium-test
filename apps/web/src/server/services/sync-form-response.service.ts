// REG-002 — formResponse apply (append-only amendments).
//
// Unlike `beneficiary` (per-field 3-way merge), a form response is never
// overwritten destructively: every create/update appends an immutable
// `form_response_amendment` row and re-materialises the live `values` JSON. The
// amendment version (monotonic per response) is returned as the sync `version`.
//
// Runs inside the transaction opened by `sync.service.applyOp`; the cascade
// `parent_not_found` gate and idempotency check have already passed.
import type { OpOutcome, SyncEntityApply, SyncOp } from './sync-apply-types';
import { recordOp } from '../repositories/sync.repository';
import {
  createAmendment,
  createResponse,
  findResponseById,
  latestAmendmentVersion,
  updateResponseValues,
} from '../repositories/form-response.repository';
import type { Prisma } from '@prisma/client';

function asObject(value: unknown): Record<string, unknown> {
  return value && typeof value === 'object' && !Array.isArray(value)
    ? (value as Record<string, unknown>)
    : {};
}

/** Keys whose value differs (or is newly present/absent) between two objects. */
function changedFields(
  prev: Record<string, unknown>,
  next: Record<string, unknown>,
): string[] {
  const keys = new Set([...Object.keys(prev), ...Object.keys(next)]);
  const out: string[] = [];
  for (const k of keys) {
    if (JSON.stringify(prev[k]) !== JSON.stringify(next[k])) out.push(k);
  }
  return out;
}

export const applyFormResponseOp: SyncEntityApply = async (_ctx, deps, op, tx) => {
  if (op.kind === 'create') return applyCreate(deps.authorId, op, tx);
  if (op.kind === 'update') return applyUpdate(deps.authorId, op, tx);
  return applyDelete(deps.authorId, op, tx);
};

async function applyCreate(
  authorId: string,
  op: SyncOp,
  tx: Prisma.TransactionClient,
): Promise<OpOutcome> {
  // PK collision → treat as idempotent replay of the create.
  const existing = await findResponseById(tx, op.entityId);
  if (existing) {
    const version = await latestAmendmentVersion(tx, op.entityId);
    await recordOp(tx, {
      opId: op.opId,
      entityType: op.entityType,
      entityId: op.entityId,
      kind: 'create',
      authorId,
      deviceId: op.deviceId ?? null,
      result: 'dropped',
      resultVersion: version,
    });
    return { opId: op.opId, result: 'dropped', reason: 'already_applied', entityId: op.entityId };
  }

  const formDefinitionId = op.fields.formDefinitionId as string | undefined;
  if (!formDefinitionId) {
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

  const values = asObject(op.fields.values);
  const status = (op.fields.status as string | undefined) ?? 'submitted';
  const submittedAt = op.fields.submittedAt
    ? new Date(op.fields.submittedAt as string | number)
    : null;

  await createResponse(tx, {
    id: op.entityId,
    formDefinitionId,
    beneficiaryId: (op.fields.beneficiaryId as string | undefined) ?? null,
    userId: authorId,
    values,
    status,
    submittedAt,
  });
  await createAmendment(tx, {
    responseId: op.entityId,
    version: 1,
    previousValues: {},
    newValues: values,
    changedFields: Object.keys(values),
    amendedBy: authorId,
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
  const current = await findResponseById(tx, op.entityId);
  if (!current || current.status === 'deleted') {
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

  const prevValues = asObject(current.values);
  const incoming = asObject(op.fields.values);
  // Amendment-only merge: never destructively overwrite; shallow-merge the
  // incoming field deltas over the materialised values.
  const nextValues = { ...prevValues, ...incoming };
  const fields = changedFields(prevValues, nextValues);

  if (fields.length === 0 && op.fields.status === undefined) {
    const version = await latestAmendmentVersion(tx, op.entityId);
    await recordOp(tx, {
      opId: op.opId,
      entityType: op.entityType,
      entityId: op.entityId,
      kind: 'update',
      authorId,
      deviceId: op.deviceId ?? null,
      result: 'dropped',
      resultVersion: version,
    });
    return { opId: op.opId, result: 'dropped', reason: 'no_op_after_merge', entityId: op.entityId };
  }

  const nextVersion = (await latestAmendmentVersion(tx, op.entityId)) + 1;
  const status = op.fields.status as string | undefined;
  await updateResponseValues(tx, op.entityId, nextValues, status);
  await createAmendment(tx, {
    responseId: op.entityId,
    version: nextVersion,
    previousValues: prevValues,
    newValues: nextValues,
    changedFields: fields,
    amendedBy: authorId,
  });
  await recordOp(tx, {
    opId: op.opId,
    entityType: op.entityType,
    entityId: op.entityId,
    kind: 'update',
    authorId,
    deviceId: op.deviceId ?? null,
    result: 'applied',
    resultVersion: nextVersion,
  });
  return { opId: op.opId, result: 'applied', version: nextVersion, entityId: op.entityId };
}

async function applyDelete(
  authorId: string,
  op: SyncOp,
  tx: Prisma.TransactionClient,
): Promise<OpOutcome> {
  const current = await findResponseById(tx, op.entityId);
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
  const nextVersion = (await latestAmendmentVersion(tx, op.entityId)) + 1;
  await updateResponseValues(tx, op.entityId, asObject(current.values), 'deleted');
  await createAmendment(tx, {
    responseId: op.entityId,
    version: nextVersion,
    previousValues: asObject(current.values),
    newValues: asObject(current.values),
    changedFields: ['status'],
    amendedBy: authorId,
    reason: 'soft-delete via sync',
  });
  await recordOp(tx, {
    opId: op.opId,
    entityType: op.entityType,
    entityId: op.entityId,
    kind: 'delete',
    authorId,
    deviceId: op.deviceId ?? null,
    result: 'applied',
    resultVersion: nextVersion,
  });
  return { opId: op.opId, result: 'applied', version: nextVersion, entityId: op.entityId };
};
