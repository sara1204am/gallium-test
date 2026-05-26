// REQ-26: beneficiary ↔ form integration. CRUD around `beneficiary_form_assignment`
// plus a thin lookup that lists every form (and its latest response) bound to
// a beneficiary, for the Forms tab on the beneficiary detail page.
//
// Restored from master in Phase 7b. The `beneficiary_form_assignment` and
// `form_definition` models are unchanged from master, so this is verbatim
// except for the published-form filter the assignment workflow relies on.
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

export interface AssignableForm {
  id: string;
  slug: string;
  name: string;
  version: number;
}

export async function assignForm(
  ctx: RequestContext,
  assignedBy: string,
  input: AssignFormInput,
): Promise<AssignmentRow> {
  // Only published (active, non-deleted) form_definitions can be assigned.
  const form = await ctx.prisma.form_definition.findUnique({
    where: { id: input.formDefinitionId },
    select: { id: true, name: true, slug: true, status: true, softDelete: true },
  });
  if (!form || form.softDelete || form.status !== 'active') throw new NotFoundError('form_not_found');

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

/**
 * Published forms available to assign to a beneficiary. Powers the "assign"
 * picker in the Forms tab.
 */
export async function listAssignableForms(ctx: RequestContext): Promise<AssignableForm[]> {
  const rows = await ctx.prisma.form_definition.findMany({
    where: { status: 'active', softDelete: false },
    select: { id: true, slug: true, name: true, version: true },
    orderBy: { name: 'asc' },
    take: 200,
  });
  return rows.map((r) => ({ id: r.id, slug: r.slug, name: r.name, version: r.version }));
}

export async function markCompleted(
  ctx: RequestContext,
  assignmentId: string,
): Promise<void> {
  const existing = await ctx.prisma.beneficiary_form_assignment.findUnique({
    where: { id: assignmentId },
    select: { id: true },
  });
  if (!existing) throw new NotFoundError('assignment_not_found');
  await ctx.prisma.beneficiary_form_assignment.update({
    where: { id: assignmentId },
    data: { status: 'completed', completedAt: new Date() },
  });
}

export async function deleteAssignment(
  ctx: RequestContext,
  assignmentId: string,
): Promise<void> {
  const existing = await ctx.prisma.beneficiary_form_assignment.findUnique({
    where: { id: assignmentId },
    select: { id: true },
  });
  if (!existing) throw new NotFoundError('assignment_not_found');
  await ctx.prisma.beneficiary_form_assignment.delete({
    where: { id: assignmentId },
  });
}
