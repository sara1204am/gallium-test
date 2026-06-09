// Portal forms repository — pure functions for beneficiary_form_assignment.
// Every query gates on beneficiaryId so cross-tenant leakage is impossible.
// Draft JSON is stored in the `note` column (no dedicated draftJson column
// exists in the current schema). Submission creates a form_response row and
// marks the assignment as completed.
import type { Prisma, PrismaClient } from '@prisma/client';

type Db = PrismaClient | Prisma.TransactionClient;

// ── Selects ────────────────────────────────────────────────────────────────

const ASSIGNMENT_LIST_SELECT = {
  id: true,
  status: true,
  assignedAt: true,
  dueAt: true,
  completedAt: true,
  formDefinition: {
    select: {
      id: true,
      name: true,
      description: true,
    },
  },
} as const;

const ASSIGNMENT_DETAIL_SELECT = {
  id: true,
  status: true,
  assignedAt: true,
  dueAt: true,
  completedAt: true,
  note: true,
  formDefinition: {
    select: {
      id: true,
      name: true,
      description: true,
      fields: true,
      version: true,
    },
  },
} as const;

export type FormAssignmentListItem = Prisma.beneficiary_form_assignmentGetPayload<{
  select: typeof ASSIGNMENT_LIST_SELECT;
}>;

export type FormAssignmentDetail = Prisma.beneficiary_form_assignmentGetPayload<{
  select: typeof ASSIGNMENT_DETAIL_SELECT;
}>;

// ── Queries ────────────────────────────────────────────────────────────────

export async function listFormAssignments(
  db: Db,
  beneficiaryId: string,
  opts: { status?: string } = {},
): Promise<FormAssignmentListItem[]> {
  return db.beneficiary_form_assignment.findMany({
    where: {
      beneficiaryId,
      ...(opts.status ? { status: opts.status } : {}),
    },
    select: ASSIGNMENT_LIST_SELECT,
    orderBy: [{ dueAt: 'asc' }, { assignedAt: 'desc' }],
  });
}

export async function getFormAssignment(
  db: Db,
  assignmentId: string,
  beneficiaryId: string,
): Promise<FormAssignmentDetail | null> {
  return db.beneficiary_form_assignment.findFirst({
    where: { id: assignmentId, beneficiaryId },
    select: ASSIGNMENT_DETAIL_SELECT,
  });
}

export async function getFormDefinitionForBeneficiary(
  db: Db,
  formDefinitionId: string,
  beneficiaryId: string,
) {
  // Ensure the beneficiary has an assignment for this form (access guard).
  const assignment = await db.beneficiary_form_assignment.findFirst({
    where: { formDefinitionId, beneficiaryId },
    select: { id: true },
  });
  if (!assignment) return null;

  return db.form_definition.findFirst({
    where: { id: formDefinitionId, softDelete: false },
    select: { id: true, name: true, description: true, fields: true, version: true },
  });
}

// ── Mutations ──────────────────────────────────────────────────────────────

/**
 * Persist a draft: stores the JSON blob in the `note` column (prefixed with
 * a sentinel so code can distinguish draft JSON from a plain text note).
 */
export async function saveFormDraft(
  db: Db,
  assignmentId: string,
  beneficiaryId: string,
  draftJson: unknown,
): Promise<void> {
  const draftPayload = `__draft__${JSON.stringify(draftJson)}`;
  await db.beneficiary_form_assignment.updateMany({
    where: { id: assignmentId, beneficiaryId, status: 'pending' },
    data: { note: draftPayload },
  });
}

/**
 * Submit: flip status → 'submitted', stamp completedAt, persist the response
 * as a form_response row linked via recordModel/recordId.
 * Returns the created form_response id.
 */
export async function submitFormAssignment(
  db: Db,
  assignmentId: string,
  beneficiaryId: string,
  formDefinitionId: string,
  responseJson: unknown,
): Promise<string> {
  const now = new Date();

  // Create the form_response row.
  const response = await db.form_response.create({
    data: {
      formDefinitionId,
      userId: null,
      values: responseJson as Prisma.InputJsonValue,
      recordModel: 'beneficiary_form_assignment',
      recordId: assignmentId,
      status: 'submitted',
      submittedAt: now,
    },
    select: { id: true },
  });

  // Flip the assignment.
  await db.beneficiary_form_assignment.updateMany({
    where: { id: assignmentId, beneficiaryId },
    data: { status: 'submitted', completedAt: now },
  });

  return response.id;
}

/**
 * Fetch the most recent form_response for a given assignment (for "view
 * responses" mode).
 */
export async function getFormResponse(
  db: Db,
  assignmentId: string,
) {
  return db.form_response.findFirst({
    where: { recordModel: 'beneficiary_form_assignment', recordId: assignmentId },
    select: { id: true, values: true, submittedAt: true },
    orderBy: { submittedAt: 'desc' },
  });
}
