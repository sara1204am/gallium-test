// Standalone Forms service.
// Owns: authoring (list/detail/create from an existing published form,
// placement CRUD, single-use access tokens) + the public token surface
// (render + anonymous submit + auto-routing alert enqueue).
//
// Phase 7b restores the AUTHORING surface that Phase 7a left out. The runtime
// models (`form_standalone`, `form_placement`, `form_access_token`,
// `form_response`) are unchanged from master.
//
// AI NOTE: master created standalones from a natural-language description via
// the LLM (`createFromDescription`). That AI path is Phase 8 — see the
// TODO(form-redesign Phase 8) seam below. For now authoring binds a standalone
// to an EXISTING published `form_definition`.

import crypto from 'node:crypto';
import type { RequestContext } from '../http/context';
import {
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnauthorizedError,
} from '../http/errors';
import { enforce as aclEnforce } from '../auth/acl';
import { standaloneAlertQueue } from '../queues/standalone-alert.queue';
import type {
  AddPlacementInput,
  CreateStandaloneInput,
  IssueTokenInput,
  SubmitStandaloneInput,
} from '../http/schemas/standalone-forms';

const STANDALONE_LIST_SELECT = {
  id: true,
  name: true,
  description: true,
  activationKind: true,
  portalVisible: true,
  anonymousAllowed: true,
  alertTargetRole: true,
  status: true,
  createdAt: true,
  formDefinition: { select: { id: true, slug: true, version: true } },
} as const;

// ─── helpers ─────────────────────────────────────────────────────────────────

function hashToken(token: string): string {
  return crypto.createHash('sha256').update(token).digest('hex');
}

function generateToken(): string {
  return crypto.randomBytes(32).toString('base64url');
}

// ─── admin: list / detail ────────────────────────────────────────────────────

export async function listStandalones(ctx: RequestContext, roles: string[]) {
  if (!(await aclEnforce(roles, 'form:*', 'read'))) throw new ForbiddenError('forbidden');
  return ctx.prisma.form_standalone.findMany({
    select: STANDALONE_LIST_SELECT,
    orderBy: { createdAt: 'desc' },
    take: 100,
  });
}

export async function getStandalone(ctx: RequestContext, roles: string[], id: string) {
  if (!(await aclEnforce(roles, 'form:*', 'read'))) throw new ForbiddenError('forbidden');
  const row = await ctx.prisma.form_standalone.findUnique({
    where: { id },
    include: {
      formDefinition: { select: { id: true, slug: true, name: true, version: true, fields: true } },
      placements: { select: { id: true, kind: true, target: true, configJson: true } },
      accessTokens: {
        select: { id: true, recipient: true, expiresAt: true, consumedAt: true, createdAt: true },
        orderBy: { createdAt: 'desc' },
        take: 20,
      },
    },
  });
  if (!row) throw new NotFoundError('standalone_not_found');
  return row;
}

/** Published forms a standalone can be bound to. Powers the create picker. */
export async function listPublishableForms(ctx: RequestContext, roles: string[]) {
  if (!(await aclEnforce(roles, 'form:*', 'read'))) throw new ForbiddenError('forbidden');
  return ctx.prisma.form_definition.findMany({
    where: { status: 'active', softDelete: false },
    select: { id: true, slug: true, name: true, version: true },
    orderBy: { name: 'asc' },
    take: 200,
  });
}

// ─── admin: create from an existing published form ───────────────────────────

export async function createStandalone(
  ctx: RequestContext,
  roles: string[],
  input: CreateStandaloneInput,
) {
  if (!(await aclEnforce(roles, 'form:*', 'update'))) throw new ForbiddenError('forbidden');

  const form = await ctx.prisma.form_definition.findUnique({
    where: { id: input.formDefinitionId },
    select: { id: true, name: true, description: true, status: true, softDelete: true },
  });
  if (!form || form.softDelete || form.status !== 'active') throw new NotFoundError('form_not_found');

  // biome-ignore lint/style/noNonNullAssertion: route handler injects user
  const userId = ctx.user!.id;

  const standalone = await ctx.prisma.form_standalone.create({
    data: {
      formDefinitionId: form.id,
      name: input.name ?? form.name,
      description: input.description ?? form.description ?? null,
      activationKind: input.activationKind,
      activationValue: input.activationValue as object,
      portalVisible: input.portalVisible,
      anonymousAllowed: input.anonymousAllowed,
      alertTargetRole: input.alertTargetRole ?? null,
      status: 'active',
      createdBy: userId,
      updatedAt: Date.now(),
    },
  });

  return { standalone };
}

// TODO(form-redesign Phase 8): AI — `createFromDescription`. Master generated a
// brand-new form_definition from a natural-language description via the LLM
// (prompt `ai/prompts/standalone-form-from-description`, removed in Phase 0).
// Rebuild that AI authoring path in Phase 8: prompt → schema → create
// form_definition + form_standalone in one transaction, defaulting
// `alertTargetRole` to the AI's suggested role.

// ─── admin: placements ───────────────────────────────────────────────────────

export async function addPlacement(
  ctx: RequestContext,
  roles: string[],
  standaloneId: string,
  input: AddPlacementInput,
) {
  if (!(await aclEnforce(roles, 'form:*', 'update'))) throw new ForbiddenError('forbidden');
  const exists = await ctx.prisma.form_standalone.findUnique({
    where: { id: standaloneId },
    select: { id: true },
  });
  if (!exists) throw new NotFoundError('standalone_not_found');

  return ctx.prisma.form_placement.create({
    data: {
      formStandaloneId: standaloneId,
      kind: input.kind,
      target: input.target,
      configJson: input.config as object,
      updatedAt: Date.now(),
    },
  });
}

// ─── admin: tokens ───────────────────────────────────────────────────────────

export async function issueAccessToken(
  ctx: RequestContext,
  roles: string[],
  standaloneId: string,
  input: IssueTokenInput,
) {
  if (!(await aclEnforce(roles, 'form:*', 'update'))) throw new ForbiddenError('forbidden');
  const standalone = await ctx.prisma.form_standalone.findUnique({
    where: { id: standaloneId },
    select: { id: true, status: true },
  });
  if (!standalone) throw new NotFoundError('standalone_not_found');
  if (standalone.status !== 'active') throw new ConflictError('standalone_inactive');

  const token = generateToken();
  const expiresAt = new Date(Date.now() + input.expiresInMinutes * 60_000);
  // biome-ignore lint/style/noNonNullAssertion: route handler injects user
  const userId = ctx.user!.id;

  const row = await ctx.prisma.form_access_token.create({
    data: {
      formStandaloneId: standaloneId,
      tokenHash: hashToken(token),
      recipient: input.recipient ?? null,
      expiresAt,
      createdBy: userId,
    },
    select: { id: true, expiresAt: true, recipient: true },
  });

  // The plain token is returned ONCE. The DB stores only the hash.
  return {
    ...row,
    token,
    url: `/f/${token}`,
  };
}

// ─── public: render + submit ─────────────────────────────────────────────────

/**
 * Resolve a token-gated standalone form for anonymous filling. Validates the
 * single-use access token (exists / not consumed / not expired) and the parent
 * standalone's `active` status before exposing any schema.
 */
export async function getStandaloneByToken(ctx: RequestContext, token: string) {
  if (!token || token.length < 16) throw new UnauthorizedError('invalid_token');
  const tokenHash = hashToken(token);
  const row = await ctx.prisma.form_access_token.findUnique({
    where: { tokenHash },
    include: {
      standalone: {
        include: {
          formDefinition: {
            select: {
              id: true,
              slug: true,
              name: true,
              version: true,
              fields: true,
              description: true,
            },
          },
        },
      },
    },
  });
  if (!row) throw new UnauthorizedError('invalid_token');
  if (row.consumedAt) throw new ConflictError('token_consumed');
  if (row.expiresAt.getTime() < Date.now()) throw new UnauthorizedError('token_expired');
  if (row.standalone.status !== 'active') throw new ConflictError('standalone_inactive');
  return {
    formDefinition: row.standalone.formDefinition,
    standalone: {
      id: row.standalone.id,
      name: row.standalone.name,
      description: row.standalone.description,
    },
    expiresAt: row.expiresAt,
  };
}

/**
 * Anonymous single-use submit. Consumes the token BEFORE creating the response
 * (inside one transaction) so a race can't reuse it, then fires the auto-routing
 * alert job (fire-and-forget).
 */
export async function submitStandalone(
  ctx: RequestContext,
  token: string,
  input: SubmitStandaloneInput,
  ip: string | null,
): Promise<{ responseId: string }> {
  if (!token || token.length < 16) throw new UnauthorizedError('invalid_token');
  const tokenHash = hashToken(token);

  return ctx.prisma.$transaction(async (tx) => {
    const tok = await tx.form_access_token.findUnique({
      where: { tokenHash },
      include: {
        standalone: {
          select: {
            id: true,
            formDefinitionId: true,
            anonymousAllowed: true,
            status: true,
          },
        },
      },
    });
    if (!tok) throw new UnauthorizedError('invalid_token');
    if (tok.consumedAt) throw new ConflictError('token_consumed');
    if (tok.expiresAt.getTime() < Date.now()) throw new UnauthorizedError('token_expired');
    if (tok.standalone.status !== 'active') throw new ConflictError('standalone_inactive');
    if (!tok.standalone.anonymousAllowed) throw new ForbiddenError('anonymous_not_allowed');

    // Consume token (single-use) BEFORE creating the response.
    await tx.form_access_token.update({
      where: { tokenHash },
      data: { consumedAt: new Date(), ipAddress: ip },
    });

    const response = await tx.form_response.create({
      data: {
        formDefinitionId: tok.standalone.formDefinitionId,
        userId: null,
        values: input.values as object,
        ipAddress: ip,
      },
      select: { id: true, submittedAt: true },
    });

    // Fire-and-forget auto-routing alert. The worker owns retries.
    void standaloneAlertQueue
      .add('route-and-alert', {
        responseId: response.id,
        formStandaloneId: tok.standalone.id,
        values: input.values,
      })
      .catch((err: unknown) => ctx.logger.warn({ err }, 'standalone: alert enqueue failed'));

    return { responseId: response.id };
  });
}
