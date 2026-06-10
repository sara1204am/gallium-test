// REG-005 — subjectConsentAcceptance apply (legal-critical, idempotent).
//
// A consent acceptance is an immutable legal record: once written it is never
// updated or deleted via sync. The legal-critical requirement is idempotency
// under offline duplication — two devices accepting the SAME consent (subject +
// model + agreement version) while offline must collapse to ONE server row. The
// unique index `subject_consent_acceptance_identity_uq` enforces this; the
// second op is dropped with `already_applied`.
//
// Schema reality (trusted over the phase doc): the table has no
// `consentVersion`/`channel`/`officeId`/`version`/`softDelete` columns. The
// acceptance identity is (subjectId, model, agreementId, translationId);
// translationId pins the agreement version/locale that was accepted.
import type { OpOutcome, SyncEntityApply, SyncOp } from './sync-apply-types';
import { recordOp } from '../repositories/sync.repository';
import type { Prisma } from '@prisma/client';

export const CONSENT_DEFAULT_MODEL = 'beneficiary';

function isUniqueViolation(e: unknown): boolean {
  return (
    typeof e === 'object' &&
    e !== null &&
    (e as { code?: string }).code === 'P2002'
  );
}

export const applyConsentOp: SyncEntityApply = async (_ctx, deps, op, tx) => {
  // Consent records are immutable: update/delete are not valid sync operations.
  if (op.kind !== 'create') {
    await recordOp(tx, {
      opId: op.opId,
      entityType: op.entityType,
      entityId: op.entityId,
      kind: op.kind,
      authorId: deps.authorId,
      deviceId: op.deviceId ?? null,
      result: 'dropped',
    });
    return { opId: op.opId, result: 'dropped', reason: 'not_found', entityId: op.entityId };
  }
  return applyCreate(deps.authorId, op, tx);
};

async function applyCreate(
  authorId: string,
  op: SyncOp,
  tx: Prisma.TransactionClient,
): Promise<OpOutcome> {
  const subjectId = op.fields.subjectId as string | undefined;
  const agreementId = op.fields.agreementId as string | undefined;
  const translationId = op.fields.translationId as string | undefined;
  if (!subjectId || !agreementId || !translationId) {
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

  // The unified consent_acceptance uses `subjectType` ('user' | 'beneficiary')
  // in place of the legacy polymorphic `model`. Offline acceptances originate
  // from the beneficiary portal unless the op explicitly says 'user'.
  const model = (op.fields.model as string | undefined) ?? CONSENT_DEFAULT_MODEL;
  const subjectType = model === 'user' ? 'user' : 'beneficiary';

  // Pre-check the identity tuple so the common duplicate path returns
  // `already_applied` cleanly. The unique index remains the source of truth for
  // the race where two ops insert concurrently (handled in the catch below).
  const existing = await tx.consent_acceptance.findFirst({
    where: { subjectType, subjectId, agreementId, translationId },
    select: { id: true },
  });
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
    return { opId: op.opId, result: 'dropped', reason: 'already_applied', entityId: existing.id };
  }

  try {
    await tx.consent_acceptance.create({
      data: {
        id: op.entityId,
        subjectId,
        subjectType,
        agreementId,
        translationId,
        ...(op.fields.acceptedAt
          ? { acceptedAt: new Date(op.fields.acceptedAt as string | number) }
          : {}),
        ip: (op.fields.ip as string | undefined) ?? null,
      },
    });
  } catch (e) {
    if (isUniqueViolation(e)) {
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
    throw e;
  }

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
