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

import crypto from 'node:crypto';
import type { RequestContext } from '../http/context';
import { ConflictError, NotFoundError } from '../http/errors';
import { notificationQueue } from '../queues/notification.queue';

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
