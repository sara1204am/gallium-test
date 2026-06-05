// REG-002 — Prisma access for `form_response` + `form_response_amendment`.
//
// form_response sync is append-only: every create/update writes an immutable
// `form_response_amendment` row capturing the before/after values and the
// changed field set. The live `form_response.values` JSON is the materialised
// projection of the latest amendment. The amendment `version` (monotonic per
// response) doubles as the sync `version` returned to the client, because the
// `form_response` table itself carries no optimistic-lock column.
//
// Schema reality (trusted over the phase doc, which referenced columns that do
// not exist): `form_response` has no `version`/`softDelete`/`officeId`/
// `beneficiaryId` columns. The beneficiary link is the polymorphic
// `recordModel`/`recordId` pair; soft-delete is modelled as `status='deleted'`.
import type { Prisma } from '@prisma/client';

type Tx = Prisma.TransactionClient;

export const FORM_RESPONSE_RECORD_MODEL = 'beneficiary';

export interface FormResponseRow {
  id: string;
  formDefinitionId: string;
  recordId: string | null;
  recordModel: string | null;
  values: Prisma.JsonValue;
  status: string;
}

export async function findResponseById(tx: Tx, id: string): Promise<FormResponseRow | null> {
  return tx.form_response.findUnique({
    where: { id },
    select: {
      id: true,
      formDefinitionId: true,
      recordId: true,
      recordModel: true,
      values: true,
      status: true,
    },
  });
}

/** The current (highest) amendment version for a response, or 0 if none. */
export async function latestAmendmentVersion(tx: Tx, responseId: string): Promise<number> {
  const latest = await tx.form_response_amendment.findFirst({
    where: { responseId },
    orderBy: { version: 'desc' },
    select: { version: true },
  });
  return latest?.version ?? 0;
}

export interface CreateResponseInput {
  id: string;
  formDefinitionId: string;
  beneficiaryId: string | null;
  userId: string | null;
  values: Record<string, unknown>;
  status: string;
  submittedAt: Date | null;
}

export async function createResponse(tx: Tx, input: CreateResponseInput): Promise<FormResponseRow> {
  return tx.form_response.create({
    data: {
      id: input.id,
      formDefinitionId: input.formDefinitionId,
      userId: input.userId,
      values: input.values as Prisma.InputJsonValue,
      status: input.status,
      recordModel: input.beneficiaryId ? FORM_RESPONSE_RECORD_MODEL : null,
      recordId: input.beneficiaryId,
      ...(input.submittedAt ? { submittedAt: input.submittedAt } : {}),
    },
    select: {
      id: true,
      formDefinitionId: true,
      recordId: true,
      recordModel: true,
      values: true,
      status: true,
    },
  });
}

/** Materialise the latest values JSON onto the live row (status optional). */
export async function updateResponseValues(
  tx: Tx,
  id: string,
  values: Record<string, unknown>,
  status?: string,
): Promise<void> {
  await tx.form_response.update({
    where: { id },
    data: {
      values: values as Prisma.InputJsonValue,
      ...(status ? { status } : {}),
    },
  });
}

export interface AmendmentInput {
  responseId: string;
  version: number;
  previousValues: Record<string, unknown>;
  newValues: Record<string, unknown>;
  changedFields: string[];
  amendedBy: string;
  reason?: string | null;
}

export async function createAmendment(tx: Tx, input: AmendmentInput): Promise<void> {
  await tx.form_response_amendment.create({
    data: {
      responseId: input.responseId,
      version: input.version,
      previousValues: input.previousValues as Prisma.InputJsonValue,
      newValues: input.newValues as Prisma.InputJsonValue,
      changedFields: input.changedFields as Prisma.InputJsonValue,
      amendedBy: input.amendedBy,
      reason: input.reason ?? null,
    },
  });
}
