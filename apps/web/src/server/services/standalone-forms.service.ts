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
  ValidationError,
} from '../http/errors';
import { enforce as aclEnforce } from '../auth/acl';
import { standaloneAlertQueue } from '../queues/standalone-alert.queue';
import { llm } from '../ai/client';
import {
  systemPrompt as fromDescSystem,
  userPrompt as fromDescUser,
  responseSchema as fromDescSchema,
} from '../ai/prompts/standalone-form-from-description';
import type {
  AddPlacementInput,
  CreateStandaloneInput,
  CreateFromDescriptionInput,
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

// ─── admin: create from a natural-language description (AI) ───────────────────

/** Strip markdown JSON fences the model may emit despite instructions. */
function stripFence(raw: string): string {
  return raw
    .replace(/^```(?:json)?\s*/i, '')
    .replace(/\s*```\s*$/, '')
    .trim();
}

/** Mint a slug that doesn't collide with an existing `form_definition.slug`. */
async function uniqueSlug(ctx: RequestContext, base: string): Promise<string> {
  const root = base.slice(0, 90);
  let candidate = root;
  let n = 1;
  // Bounded probe — slugs are low-cardinality per office, so a few tries suffice.
  while (await ctx.prisma.form_definition.findUnique({ where: { slug: candidate }, select: { id: true } })) {
    n += 1;
    candidate = `${root}-${n}`;
  }
  return candidate;
}

/**
 * P38 — Generate a brand-new form from a natural-language description via the
 * LLM, then create the `form_definition` + bind a `form_standalone` to it in one
 * transaction. The AI's `suggestedAlertRole` (if any) seeds `alertTargetRole`.
 *
 * Capability gating (`ai.form-builder-nl`) is enforced in the Route Handler.
 */
export async function createFromDescription(
  ctx: RequestContext,
  roles: string[],
  input: CreateFromDescriptionInput,
) {
  if (!(await aclEnforce(roles, 'form:*', 'update'))) throw new ForbiddenError('forbidden');
  // biome-ignore lint/style/noNonNullAssertion: route handler injects user
  const userId = ctx.user!.id;

  // 1. Prompt → schema (logged to ai_prompt_log under surface='web').
  const t0 = Date.now();
  let status: 'ok' | 'error' = 'ok';
  let model = 'unknown';
  let inputTokens = 0;
  let outputTokens = 0;
  let rawText: string;
  try {
    const result = await llm().complete({
      system: fromDescSystem,
      user: fromDescUser({ description: input.description }),
      json: true,
      maxTokens: 4_000,
    });
    rawText = result.text;
    model = result.model;
    inputTokens = result.usage?.inputTokens ?? 0;
    outputTokens = result.usage?.outputTokens ?? 0;
  } catch (err) {
    status = 'error';
    throw err;
  } finally {
    void ctx.prisma.ai_prompt_log
      .create({
        data: {
          userId,
          officeId: ctx.user?.officeIds?.[0] ?? null,
          feature: 'standalone.from-description',
          surface: 'web',
          model,
          inputTokens,
          outputTokens,
          durationMs: Date.now() - t0,
          status,
        },
      })
      .catch((e: unknown) => ctx.logger.warn({ err: e }, 'standalone: ai prompt log failed'));
  }

  const text = stripFence(rawText).trim();
  if (!text) throw new ValidationError('ai_empty_response');
  let parsed: unknown;
  try {
    parsed = JSON.parse(text);
  } catch {
    throw new ValidationError('ai_invalid_response');
  }
  const spec = fromDescSchema.parse(parsed);

  // 2. Create the form_definition + bind a standalone in one transaction.
  const slug = await uniqueSlug(ctx, input.slug ?? spec.slug);
  const name = input.name ?? spec.name;

  const { standalone, formDefinitionId } = await ctx.prisma.$transaction(async (tx) => {
    const form = await tx.form_definition.create({
      data: {
        id: crypto.randomUUID(),
        slug,
        name,
        description: spec.description ?? null,
        fields: spec.fields as object,
        status: 'active',
        updatedAt: Date.now(),
      },
      select: { id: true },
    });

    const created = await tx.form_standalone.create({
      data: {
        formDefinitionId: form.id,
        name,
        description: spec.description ?? null,
        activationKind: 'always',
        activationValue: {},
        portalVisible: input.portalVisible,
        anonymousAllowed: input.anonymousAllowed,
        alertTargetRole: spec.suggestedAlertRole ?? null,
        status: 'active',
        createdBy: userId,
        updatedAt: Date.now(),
      },
    });

    return { standalone: created, formDefinitionId: form.id };
  });

  return { standalone, formDefinitionId, suggestedAlertRole: spec.suggestedAlertRole ?? null };
}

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
