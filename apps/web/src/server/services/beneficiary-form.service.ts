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
//
// Token-minting (form-engine redesign): with the `/forms` runtime UI removed,
// the "Open" link on a beneficiary assignment routes through the same
// `form_access_token` model the Standalone Forms surface uses. We ensure each
// assigned form has a paired `form_standalone` (idempotent upsert) and mint a
// fresh single-use token bound to it. The plaintext token is returned ONCE in
// the response; the DB stores only the SHA-256 hash.
//
// Sub-project C (Casper forms-on-case approval workflow):
// - assignForm now denormalizes approvalRequired / approverRoles.
// - canApproveAssignment (shared helper, exported).
// - saveDraft, submitForm, approveForm, rejectForm — form lifecycle.
// - listPendingValidation — queue of assignments awaiting the caller's approval.
// - listAssignmentsForBeneficiary extended with approval fields + canApprove.

import crypto from 'node:crypto';
import type { Prisma } from '@prisma/client';
import type { RequestContext } from '../http/context';
import { ConflictError, ForbiddenError, NotFoundError } from '../http/errors';
import { enforce } from '../auth/acl';
import { resolveOfficeScope } from '../auth/office-scope';
import { assertBeneficiaryAccess } from './beneficiary-access';
import { notificationQueue } from '../queues/notification.queue';
import { extractMeasurementsForAssignment } from './outcome-extraction.service';

function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function generateToken(): string {
  return crypto.randomBytes(32).toString('base64url');
}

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
  // Sub-project C — approval workflow fields
  formStatus: string | null;
  approvalRequired: boolean;
  approverRoles: string[];
  approvedBy: string | null;
  approvedAt: string | null;
  rejectionReason: string | null;
  approverName: string | null;
  /** True when the current request user may approve/reject this assignment. */
  canApprove: boolean;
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
    select: { id: true, name: true, slug: true, status: true, softDelete: true, approvalRequired: true, approverRoles: true },
  });
  if (!form || form.softDelete || form.status !== 'active') throw new NotFoundError('form_not_found');

  // Denormalize approval settings at assign time so eligibility is stable even
  // if the form_definition is later edited (Sub-project C requirement).
  const approverRolesArr = Array.isArray(form.approverRoles) ? (form.approverRoles as string[]) : [];

  const row = await ctx.prisma.beneficiary_form_assignment.create({
    data: {
      beneficiaryId: input.beneficiaryId,
      formDefinitionId: input.formDefinitionId,
      assignedBy,
      dueAt: input.dueAt ?? null,
      note: input.note ?? null,
      status: 'pending',
      approvalRequired: form.approvalRequired,
      approverRoles: approverRolesArr as Prisma.InputJsonValue,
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
    formStatus: row.formStatus ?? null,
    approvalRequired: row.approvalRequired,
    approverRoles: approverRolesArr,
    approvedBy: null,
    approvedAt: null,
    rejectionReason: null,
    approverName: null,
    canApprove: false,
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
      approver: { select: { firstName: true, lastName: true } },
      beneficiary: { select: { officeId: true } },
    },
  });

  // Compute canApprove for each row in parallel.
  return Promise.all(
    rows.map(async (row) => {
      const approverRoles = Array.isArray(row.approverRoles) ? (row.approverRoles as string[]) : [];
      const beneficiaryOfficeId = row.beneficiary.officeId ?? '';
      const canApprove = await canApproveAssignment(ctx, {
        approverRoles,
        beneficiaryOfficeId,
      });
      const approverFirstName = row.approver?.firstName ?? null;
      const approverLastName = row.approver?.lastName ?? null;
      const approverName =
        approverFirstName || approverLastName
          ? [approverFirstName, approverLastName].filter(Boolean).join(' ')
          : null;
      return {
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
        formStatus: row.formStatus ?? null,
        approvalRequired: row.approvalRequired,
        approverRoles,
        approvedBy: row.approvedBy ?? null,
        approvedAt: row.approvedAt?.toISOString() ?? null,
        rejectionReason: row.rejectionReason ?? null,
        approverName,
        canApprove,
      };
    }),
  );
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

// ─── Sub-project C: form approval workflow ────────────────────────────────────

/**
 * Shape passed to canApproveAssignment. May be derived from a full assignment
 * row (supply approverRoles + beneficiaryOfficeId) without fetching the full
 * beneficiary separately, because the caller already has these values.
 */
export interface ApprovalEligibilityArgs {
  /** Denormalized approverRoles on the assignment. */
  approverRoles: string[];
  /** officeId of the beneficiary the assignment belongs to. */
  beneficiaryOfficeId: string;
}

/**
 * Shared approver-eligibility check (exported for tests + route handlers).
 *
 * Returns true iff ALL of:
 *   (a) enforce(roles, 'beneficiary:*', 'write') — caller can write beneficiaries
 *       (editors, admins, super_admins; viewers cannot approve).
 *   (b) roles ∩ assignment.approverRoles ≠ ∅ — caller holds a role listed on
 *       the assignment's approver list.
 *   (c) beneficiary's officeId ∈ caller's office scope (resolveOfficeScope →
 *       undefined means admin-all, which always passes).
 *
 * ACL object/action rationale: 'beneficiary:*' + 'write' is the exact policy
 * that `assertBeneficiaryAccess` uses for any beneficiary write operation and
 * is the narrowest grant that distinguishes editors from viewers. It is already
 * seeded for 'role:editor' and 'role:admin' (which inherits via 'admin' action).
 */
export async function canApproveAssignment(
  ctx: RequestContext,
  args: ApprovalEligibilityArgs,
): Promise<boolean> {
  const roles = ctx.user?.roles ?? [];

  // (a) Role must have write access to beneficiaries.
  if (!(await enforce(roles, 'beneficiary:*', 'write'))) return false;

  // (b) Caller must hold at least one of the approverRoles.
  if (args.approverRoles.length === 0) return false;
  const hasApproverRole = roles.some((r) => args.approverRoles.includes(r));
  if (!hasApproverRole) return false;

  // (c) Beneficiary's office must be within the caller's reachable scope.
  const scope = await resolveOfficeScope(ctx, 'beneficiary:*');
  // undefined → admin scope → no office filter needed
  if (scope !== undefined && !scope.includes(args.beneficiaryOfficeId)) return false;

  return true;
}

// ─── saveDraft ────────────────────────────────────────────────────────────────

export async function saveDraft(
  ctx: RequestContext,
  assignmentId: string,
  values: Record<string, unknown>,
): Promise<{ responseId: string }> {
  // assertBeneficiaryAccess resolves the beneficiaryId from the assignment via
  // a separate lookup below; we first get the assignment to know which beneficiary.
  const assignment = await ctx.prisma.beneficiary_form_assignment.findUnique({
    where: { id: assignmentId },
    select: { id: true, beneficiaryId: true, formDefinitionId: true },
  });
  if (!assignment) throw new NotFoundError('assignment_not_found');

  // L1+L2 guard: role check + office scope via beneficiary lookup.
  await assertBeneficiaryAccess(ctx, assignment.beneficiaryId, 'write');

  const result = await ctx.prisma.$transaction(async (tx) => {
    // Upsert: one response per assignment in draft/pending_approval/rejected
    // state. We match on recordModel+recordId; if one already exists we update
    // it in place (don't accumulate draft history).
    const existing = await tx.form_response.findFirst({
      where: { recordModel: 'beneficiary_form_assignment', recordId: assignmentId },
      select: { id: true },
    });

    let responseId: string;
    if (existing) {
      await tx.form_response.update({
        where: { id: existing.id },
        data: { values: values as Prisma.InputJsonValue, status: 'draft' },
        select: { id: true },
      });
      responseId = existing.id;
    } else {
      const created = await tx.form_response.create({
        data: {
          formDefinitionId: assignment.formDefinitionId,
          userId: ctx.user?.id ?? null,
          values: values as Prisma.InputJsonValue,
          ipAddress: ctx.ip ?? null,
          status: 'draft',
          recordModel: 'beneficiary_form_assignment',
          recordId: assignmentId,
        },
        select: { id: true },
      });
      responseId = created.id;
    }

    await tx.beneficiary_form_assignment.update({
      where: { id: assignmentId },
      data: { formStatus: 'draft' },
    });

    return { responseId };
  });

  ctx.logger.info({ assignmentId, responseId: result.responseId }, 'beneficiary.form.draft.saved');
  return result;
}

// ─── submitForm ───────────────────────────────────────────────────────────────

export async function submitForm(
  ctx: RequestContext,
  assignmentId: string,
  values: Record<string, unknown>,
): Promise<{ responseId: string; formStatus: string }> {
  const assignment = await ctx.prisma.beneficiary_form_assignment.findUnique({
    where: { id: assignmentId },
    select: {
      id: true,
      beneficiaryId: true,
      formDefinitionId: true,
      approvalRequired: true,
      formStatus: true,
    },
  });
  if (!assignment) throw new NotFoundError('assignment_not_found');

  await assertBeneficiaryAccess(ctx, assignment.beneficiaryId, 'write');

  const newFormStatus = assignment.approvalRequired ? 'pending_approval' : 'approved';
  const responseStatus = assignment.approvalRequired ? 'pending_approval' : 'approved';

  const result = await ctx.prisma.$transaction(async (tx) => {
    const existing = await tx.form_response.findFirst({
      where: { recordModel: 'beneficiary_form_assignment', recordId: assignmentId },
      select: { id: true },
    });

    let responseId: string;
    if (existing) {
      await tx.form_response.update({
        where: { id: existing.id },
        data: { values: values as Prisma.InputJsonValue, status: responseStatus },
        select: { id: true },
      });
      responseId = existing.id;
    } else {
      const created = await tx.form_response.create({
        data: {
          formDefinitionId: assignment.formDefinitionId,
          userId: ctx.user?.id ?? null,
          values: values as Prisma.InputJsonValue,
          ipAddress: ctx.ip ?? null,
          status: responseStatus,
          recordModel: 'beneficiary_form_assignment',
          recordId: assignmentId,
        },
        select: { id: true },
      });
      responseId = created.id;
    }

    // Use UncheckedUpdateInput so we can set `approvedBy` (raw FK) to null when
    // clearing a stale rejection — UpdateInput only exposes it via the relation.
    const assignmentUpdate: Prisma.beneficiary_form_assignmentUncheckedUpdateInput = {
      formStatus: newFormStatus,
    };
    if (!assignment.approvalRequired) {
      // Auto-approve path: mark the assignment completed immediately.
      assignmentUpdate.status = 'completed';
      assignmentUpdate.completedAt = new Date();
    }
    // Re-submission from a rejected state: clear the stale rejection reason and
    // any previously-set approver fields so the row is consistent — fixes Finding 4.
    if (assignment.formStatus === 'rejected') {
      assignmentUpdate.rejectionReason = null;
      assignmentUpdate.approvedBy = null;
      assignmentUpdate.approvedAt = null;
    }

    await tx.beneficiary_form_assignment.update({
      where: { id: assignmentId },
      data: assignmentUpdate,
    });

    return { responseId, formStatus: newFormStatus };
  });

  if (!assignment.approvalRequired) {
    try {
      await extractMeasurementsForAssignment(ctx, assignmentId);
    } catch (err) {
      ctx.logger.warn({ err, assignmentId }, 'outcome extraction failed');
    }
  }

  ctx.logger.info({ assignmentId, formStatus: result.formStatus }, 'beneficiary.form.submitted');
  return result;
}

// ─── approveForm ──────────────────────────────────────────────────────────────

export async function approveForm(
  ctx: RequestContext,
  assignmentId: string,
  comment?: string,
): Promise<void> {
  const assignment = await ctx.prisma.beneficiary_form_assignment.findUnique({
    where: { id: assignmentId },
    select: {
      id: true,
      formStatus: true,
      approverRoles: true,
      beneficiaryId: true,
      formDefinitionId: true,
      beneficiary: { select: { officeId: true } },
    },
  });
  if (!assignment) throw new NotFoundError('assignment_not_found');

  const approverRoles = Array.isArray(assignment.approverRoles)
    ? (assignment.approverRoles as string[])
    : [];

  const eligible = await canApproveAssignment(ctx, {
    approverRoles,
    beneficiaryOfficeId: assignment.beneficiary.officeId ?? '',
  });
  if (!eligible) throw new ForbiddenError('approve_not_eligible');
  if (assignment.formStatus !== 'pending_approval') {
    throw new ForbiddenError('approve_not_pending');
  }

  // biome-ignore lint/style/noNonNullAssertion: withAuth ensures user is present
  const userId = ctx.user!.id;

  await ctx.prisma.$transaction(async (tx) => {
    await tx.beneficiary_form_assignment.update({
      where: { id: assignmentId },
      data: {
        formStatus: 'approved',
        approvedBy: userId,
        approvedAt: new Date(),
        status: 'completed',
        completedAt: new Date(),
      },
    });

    await tx.form_response.updateMany({
      where: { recordModel: 'beneficiary_form_assignment', recordId: assignmentId },
      data: { status: 'approved' },
    });
  });

  try {
    await extractMeasurementsForAssignment(ctx, assignmentId);
  } catch (err) {
    ctx.logger.warn({ err, assignmentId }, 'outcome extraction failed');
  }

  ctx.logger.info({ assignmentId, approvedBy: userId, comment }, 'beneficiary.form.approved');
}

// ─── rejectForm ───────────────────────────────────────────────────────────────

export async function rejectForm(
  ctx: RequestContext,
  assignmentId: string,
  reason: string,
): Promise<void> {
  const assignment = await ctx.prisma.beneficiary_form_assignment.findUnique({
    where: { id: assignmentId },
    select: {
      id: true,
      formStatus: true,
      approverRoles: true,
      beneficiary: { select: { officeId: true } },
    },
  });
  if (!assignment) throw new NotFoundError('assignment_not_found');

  const approverRoles = Array.isArray(assignment.approverRoles)
    ? (assignment.approverRoles as string[])
    : [];

  const eligible = await canApproveAssignment(ctx, {
    approverRoles,
    beneficiaryOfficeId: assignment.beneficiary.officeId ?? '',
  });
  if (!eligible) throw new ForbiddenError('reject_not_eligible');
  if (assignment.formStatus !== 'pending_approval') {
    throw new ForbiddenError('reject_not_pending');
  }

  await ctx.prisma.$transaction(async (tx) => {
    await tx.beneficiary_form_assignment.update({
      where: { id: assignmentId },
      data: {
        formStatus: 'rejected',
        rejectionReason: reason,
      },
    });

    await tx.form_response.updateMany({
      where: { recordModel: 'beneficiary_form_assignment', recordId: assignmentId },
      data: { status: 'rejected' },
    });
  });

  // biome-ignore lint/style/noNonNullAssertion: withAuth ensures user is present
  ctx.logger.info({ assignmentId, rejectedBy: ctx.user!.id }, 'beneficiary.form.rejected');
}

// ─── listPendingValidation ────────────────────────────────────────────────────

export interface PendingValidationRow {
  assignmentId: string;
  beneficiary: {
    id: string;
    firstName: string | null;
    lastName: string | null;
    caseCode: string | null;
  };
  formName: string;
  /** Timestamp from the form_response.submittedAt (when the form was last submitted). */
  submittedAt: string;
  /** userId of the person who submitted (may be null for portal-submitted). */
  submittedBy: string | null;
}

export async function listPendingValidation(
  ctx: RequestContext,
  opts: { limit?: number } = {},
): Promise<{ rows: PendingValidationRow[] }> {
  const limit = opts.limit ?? 100;
  const roles = ctx.user?.roles ?? [];

  // Resolve the caller's office scope once.
  const scope = await resolveOfficeScope(ctx, 'beneficiary:*');

  // Query all pending-approval assignments filtered by office scope at the DB level.
  const assignments = await ctx.prisma.beneficiary_form_assignment.findMany({
    where: {
      formStatus: 'pending_approval',
      ...(scope !== undefined
        ? { beneficiary: { officeId: { in: scope } } }
        : {}),
    },
    take: limit,
    orderBy: { assignedAt: 'asc' },
    include: {
      formDefinition: { select: { name: true } },
      beneficiary: {
        select: {
          id: true,
          firstName: true,
          lastName: true,
          caseCode: true,
          officeId: true,
        },
      },
    },
  });

  // Filter in code: caller's roles ∩ approverRoles must be non-empty.
  const eligible = assignments.filter((a) => {
    const approverRoles = Array.isArray(a.approverRoles) ? (a.approverRoles as string[]) : [];
    return approverRoles.length > 0 && roles.some((r) => approverRoles.includes(r));
  });

  if (eligible.length === 0) return { rows: [] };

  // Fetch the latest form_response for each eligible assignment to get submittedAt/submittedBy.
  const assignmentIds = eligible.map((a) => a.id);
  const responses = await ctx.prisma.form_response.findMany({
    where: {
      recordModel: 'beneficiary_form_assignment',
      recordId: { in: assignmentIds },
    },
    select: { recordId: true, submittedAt: true, userId: true },
    orderBy: { submittedAt: 'desc' },
  });

  // Build a map: assignmentId → latest response.
  const responseMap = new Map<string, { submittedAt: Date; userId: string | null }>();
  for (const r of responses) {
    if (r.recordId && !responseMap.has(r.recordId)) {
      responseMap.set(r.recordId, { submittedAt: r.submittedAt, userId: r.userId });
    }
  }

  const rows: PendingValidationRow[] = eligible.map((a) => {
    const resp = responseMap.get(a.id);
    return {
      assignmentId: a.id,
      beneficiary: {
        id: a.beneficiary.id,
        firstName: a.beneficiary.firstName,
        lastName: a.beneficiary.lastName,
        caseCode: a.beneficiary.caseCode ?? null,
      },
      formName: a.formDefinition.name,
      submittedAt: resp?.submittedAt.toISOString() ?? a.assignedAt.toISOString(),
      submittedBy: resp?.userId ?? null,
    };
  });

  return { rows };
}

// ─── token minting for the "Open" link ───────────────────────────────────────

export interface AssignmentTokenResult {
  token: string;
  /** Public URL the staff or beneficiary should follow to fill the form. */
  url: string;
  /** Hard expiry (UTC). */
  expiresAt: string;
}

/**
 * Ensure the form definition has a paired `form_standalone` (idempotent
 * upsert), then mint a fresh single-use `form_access_token` bound to it.
 * Returns the plaintext token + the `/f/<token>` URL. The DB stores only the
 * SHA-256 hash (see {@link hashToken}).
 *
 * The standalone we reuse is a per-form admin proxy — it is `portalVisible:
 * false`, `anonymousAllowed: true` (so the public submit path accepts the
 * token-gated submission), and bound to the form's primary office via
 * `alertTargetRole: null`. This keeps the existing `form_access_token` model
 * the single source of truth for token-gated access rather than introducing a
 * parallel beneficiary-only mechanism.
 *
 * Defaults: tokens live for 7 days unless overridden. The route handler is
 * the call site that picks `expiresInMinutes`.
 */
export async function mintAssignmentToken(
  ctx: RequestContext,
  assignmentId: string,
  opts: { expiresInMinutes?: number } = {},
): Promise<AssignmentTokenResult> {
  const expiresInMinutes = opts.expiresInMinutes ?? 7 * 24 * 60; // 7 days

  const assignment = await ctx.prisma.beneficiary_form_assignment.findUnique({
    where: { id: assignmentId },
    select: { id: true, formDefinitionId: true, status: true },
  });
  if (!assignment) throw new NotFoundError('assignment_not_found');

  const form = await ctx.prisma.form_definition.findUnique({
    where: { id: assignment.formDefinitionId },
    select: {
      id: true,
      name: true,
      description: true,
      status: true,
      softDelete: true,
    },
  });
  if (!form || form.softDelete || form.status !== 'active') {
    throw new NotFoundError('form_not_found');
  }

  // biome-ignore lint/style/noNonNullAssertion: route handler injects user
  const userId = ctx.user!.id;

  // Reuse the assignment's standalone proxy if one exists, otherwise mint it
  // lazily. We look up by `formDefinitionId` and treat the first active row
  // as the canonical proxy. This is intentionally permissive: multiple
  // standalones bound to the same form are valid (the Standalone Forms admin
  // creates these explicitly), but for the assignment-token path we just
  // need any single active row.
  let standalone = await ctx.prisma.form_standalone.findFirst({
    where: { formDefinitionId: form.id, status: 'active' },
    select: { id: true, status: true, anonymousAllowed: true },
    orderBy: { createdAt: 'asc' },
  });

  if (!standalone) {
    standalone = await ctx.prisma.form_standalone.create({
      data: {
        formDefinitionId: form.id,
        name: form.name,
        description: form.description ?? null,
        activationKind: 'always',
        activationValue: {},
        portalVisible: false,
        anonymousAllowed: true,
        alertTargetRole: null,
        status: 'active',
        createdBy: userId,
        updatedAt: Date.now(),
      },
      select: { id: true, status: true, anonymousAllowed: true },
    });
  } else if (!standalone.anonymousAllowed) {
    // The public token submit path (`standalone-forms.service.submitStandalone`)
    // refuses tokens whose parent standalone has `anonymousAllowed: false`. Flip
    // the bit so the token we mint actually works — this only widens access for
    // token holders, not for the public.
    await ctx.prisma.form_standalone.update({
      where: { id: standalone.id },
      data: { anonymousAllowed: true, updatedAt: Date.now() },
    });
  }

  if (standalone.status !== 'active') {
    throw new ConflictError('standalone_inactive');
  }

  const token = generateToken();
  const expiresAt = new Date(Date.now() + expiresInMinutes * 60_000);

  await ctx.prisma.form_access_token.create({
    data: {
      formStandaloneId: standalone.id,
      tokenHash: hashToken(token),
      recipient: null,
      expiresAt,
      createdBy: userId,
    },
    select: { id: true },
  });

  return {
    token,
    url: `/f/${token}`,
    expiresAt: expiresAt.toISOString(),
  };
}
