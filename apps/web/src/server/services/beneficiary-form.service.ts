// REQ-26: beneficiary ↔ form integration. CRUD around `beneficiary_form_assignment`
// plus a thin lookup that lists every form (and its latest response) bound to
// a beneficiary, for the Forms tab on the beneficiary detail page.
//
// Casbin layering (REQ-26 L1/L2):
//   - L1 (`form:beneficiary:*`) enforced at the route handler via withAuth roles.
//   - L2 (`form:self:assigned`) enforced by filtering on `beneficiaryId` —
//     callers from the portal pass their own `personAccount.beneficiaryId`.

import type { RequestContext } from '../http/context';
import { NotFoundError } from '../http/errors';
import { notificationQueue } from '../queues/notification.queue';

export interface AssignFormInput {
  beneficiaryId: string;
  formDefinitionId: string;
  dueAt?: Date | null;
  note?: string | null;
}

export interface AssignmentRow {
  id: string;
  beneficiaryId: string;
  formDefinitionId: string;
  formName: string;
  formSlug: string;
  assignedAt: string;
  dueAt: string | null;
  completedAt: string | null;
  status: string;
  note: string | null;
}

export async function assignForm(
  ctx: RequestContext,
  assignedBy: string,
  input: AssignFormInput,
): Promise<AssignmentRow> {
  const form = await ctx.prisma.form_definition.findUnique({
    where: { id: input.formDefinitionId },
    select: { id: true, name: true, slug: true, softDelete: true },
  });
  if (!form || form.softDelete) throw new NotFoundError('form_not_found');

  const row = await ctx.prisma.beneficiary_form_assignment.create({
    data: {
      beneficiaryId: input.beneficiaryId,
      formDefinitionId: input.formDefinitionId,
      assignedBy,
      dueAt: input.dueAt ?? null,
      note: input.note ?? null,
      status: 'pending',
    },
  });

  // REQ-28: in-app confirmation to the staff who just assigned the form.
  // The portal beneficiary doesn't have a `user` row (they authenticate via
  // `person_account`); a separate portal-notification track lands in a later
  // pass. Failures are logged and swallowed — the assignment itself is the
  // consequential side effect.
  try {
    await notificationQueue.add('assignment', {
      userId: assignedBy,
      title: `Form assigned: ${form.name}`,
      body: input.dueAt
        ? `Beneficiary must complete by ${input.dueAt.toISOString().slice(0, 10)}.`
        : `Beneficiary now sees ${form.name} in their portal.`,
      type: 1,
      link: `/beneficiaries/${input.beneficiaryId}/forms`,
    });
  } catch (err) {
    ctx.logger.warn({ err, assignmentId: row.id }, 'assignment notification enqueue failed');
  }

  return {
    id: row.id,
    beneficiaryId: row.beneficiaryId,
    formDefinitionId: row.formDefinitionId,
    formName: form.name,
    formSlug: form.slug,
    assignedAt: row.assignedAt.toISOString(),
    dueAt: row.dueAt?.toISOString() ?? null,
    completedAt: row.completedAt?.toISOString() ?? null,
    status: row.status,
    note: row.note,
  };
}

export async function listAssignmentsForBeneficiary(
  ctx: RequestContext,
  beneficiaryId: string,
): Promise<AssignmentRow[]> {
  const rows = await ctx.prisma.beneficiary_form_assignment.findMany({
    where: { beneficiaryId },
    orderBy: [{ status: 'asc' }, { assignedAt: 'desc' }],
    include: {
      formDefinition: { select: { name: true, slug: true } },
    },
  });
  return rows.map((row) => ({
    id: row.id,
    beneficiaryId: row.beneficiaryId,
    formDefinitionId: row.formDefinitionId,
    formName: row.formDefinition.name,
    formSlug: row.formDefinition.slug,
    assignedAt: row.assignedAt.toISOString(),
    dueAt: row.dueAt?.toISOString() ?? null,
    completedAt: row.completedAt?.toISOString() ?? null,
    status: row.status,
    note: row.note,
  }));
}

export async function markCompleted(
  ctx: RequestContext,
  assignmentId: string,
): Promise<void> {
  await ctx.prisma.beneficiary_form_assignment.update({
    where: { id: assignmentId },
    data: { status: 'completed', completedAt: new Date() },
  });
}

export async function deleteAssignment(
  ctx: RequestContext,
  assignmentId: string,
): Promise<void> {
  await ctx.prisma.beneficiary_form_assignment.delete({
    where: { id: assignmentId },
  });
}
