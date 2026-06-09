// Portal forms service — wraps portal-forms.repository with business logic.
// beneficiaryId always comes from JWT claims; never from client input.
import { NotFoundError, ConflictError } from '@/server/http/errors';
import {
  listFormAssignments,
  getFormAssignment,
  saveFormDraft,
  submitFormAssignment,
  getFormResponse,
  type FormAssignmentListItem,
  type FormAssignmentDetail,
} from '@/server/repositories/portal-forms.repository';
import { prisma } from '@/server/prisma';

// ── List ───────────────────────────────────────────────────────────────────

export async function listAssignments(
  beneficiaryId: string,
  opts: { status?: string } = {},
): Promise<FormAssignmentListItem[]> {
  return listFormAssignments(prisma, beneficiaryId, opts);
}

// ── Get single ─────────────────────────────────────────────────────────────

export interface AssignmentWithResponse {
  assignment: FormAssignmentDetail;
  response: { id: string; values: unknown; submittedAt: Date } | null;
}

export async function getAssignment(
  assignmentId: string,
  beneficiaryId: string,
): Promise<AssignmentWithResponse> {
  const assignment = await getFormAssignment(prisma, assignmentId, beneficiaryId);
  if (!assignment) throw new NotFoundError('form_assignment_not_found');

  const response =
    assignment.status !== 'pending'
      ? await getFormResponse(prisma, assignmentId)
      : null;

  return { assignment, response };
}

// ── Draft save ─────────────────────────────────────────────────────────────

export async function saveDraft(
  assignmentId: string,
  beneficiaryId: string,
  draftJson: unknown,
): Promise<void> {
  // Verify assignment belongs to beneficiary.
  const assignment = await getFormAssignment(prisma, assignmentId, beneficiaryId);
  if (!assignment) throw new NotFoundError('form_assignment_not_found');
  if (assignment.status !== 'pending') {
    throw new ConflictError('form_already_submitted');
  }
  await saveFormDraft(prisma, assignmentId, beneficiaryId, draftJson);
}

// ── Submit ─────────────────────────────────────────────────────────────────

export async function submitForm(
  assignmentId: string,
  beneficiaryId: string,
  responseJson: unknown,
): Promise<{ responseId: string }> {
  const assignment = await getFormAssignment(prisma, assignmentId, beneficiaryId);
  if (!assignment) throw new NotFoundError('form_assignment_not_found');
  if (assignment.status === 'submitted' || assignment.status === 'reviewed') {
    throw new ConflictError('form_already_submitted');
  }

  const responseId = await submitFormAssignment(
    prisma,
    assignmentId,
    beneficiaryId,
    assignment.formDefinition.id,
    responseJson,
  );

  return { responseId };
}
