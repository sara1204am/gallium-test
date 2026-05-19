// Standalone Forms service.
// Owns: AI form-from-description creation, placement CRUD, single-use access
// tokens, public submit (anonymous), and auto-routing alert enqueue.

import crypto from 'node:crypto';
import type { RequestContext } from '../http/context';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
  UnauthorizedError,
} from '../http/errors';
import { enforce as aclEnforce } from '../auth/acl';
import { llm } from '../ai/client';
import * as descPrompt from '../ai/prompts/standalone-form-from-description';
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

function tryExtractJson(text: string): unknown | null {
  const trimmed = text.trim();
  const fence = trimmed.match(/```(?:json)?\s*([\s\S]*?)```/);
  const candidate = (fence?.[1] ?? trimmed).trim();
  const start = candidate.indexOf('{');
  const end = candidate.lastIndexOf('}');
  if (start === -1 || end === -1 || end <= start) return null;
  try {
    return JSON.parse(candidate.slice(start, end + 1));
  } catch {
    return null;
  }
}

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

// ─── admin: create from NL description ───────────────────────────────────────

export async function createFromDescription(
  ctx: RequestContext,
  roles: string[],
  input: CreateStandaloneInput,
) {
  if (!(await aclEnforce(roles, 'form:*', 'update'))) throw new ForbiddenError('forbidden');
  if (!(await aclEnforce(roles, 'ai:*', 'read'))) throw new ForbiddenError('ai_read_denied');

  const t0 = Date.now();
  const completion = await llm().complete({
    system: descPrompt.systemPrompt,
    user: descPrompt.userPrompt({ description: input.description }),
    json: true,
    maxTokens: 1500,
  });
  const parsed = descPrompt.responseSchema.safeParse(tryExtractJson(completion.text));
  if (!parsed.success) throw new BadRequestError('ai_invalid_form');
  const schema = parsed.data;

  // Slug uniqueness — append a short suffix if taken.
  let slug = schema.slug;
  const existing = await ctx.prisma.form_definition.findUnique({ where: { slug }, select: { id: true } });
  if (existing) slug = `${schema.slug}-${crypto.randomBytes(2).toString('hex')}`;

  // biome-ignore lint/style/noNonNullAssertion: route handler injects user
  const userId = ctx.user!.id;
  const alertTargetRole = input.alertTargetRole ?? schema.suggestedAlertRole ?? null;

  ctx.logger.info({ feature: 'standalone-create', durMs: Date.now() - t0, fields: schema.fields.length }, 'standalone: AI generated form');

  return ctx.prisma.$transaction(async (tx) => {
    const formDef = await tx.form_definition.create({
      data: {
        slug,
        name: schema.name,
        description: schema.description ?? null,
        version: 1,
        fields: schema.fields as object,
        status: 'active',
        updatedAt: Date.now(),
      },
    });

    const standalone = await tx.form_standalone.create({
      data: {
        formDefinitionId: formDef.id,
        name: schema.name,
        description: schema.description ?? null,
        activationKind: input.activationKind,
        activationValue: input.activationValue as object,
        portalVisible: input.portalVisible,
        anonymousAllowed: input.anonymousAllowed,
        alertTargetRole,
        status: 'active',
        createdBy: userId,
        updatedAt: Date.now(),
      },
    });

    return { standalone, formDefinition: formDef };
  });
}

// ─── admin: placements ───────────────────────────────────────────────────────

export async function addPlacement(
  ctx: RequestContext,
  roles: string[],
  standaloneId: string,
  input: AddPlacementInput,
) {
  if (!(await aclEnforce(roles, 'form:*', 'update'))) throw new ForbiddenError('forbidden');
  const exists = await ctx.prisma.form_standalone.findUnique({ where: { id: standaloneId }, select: { id: true } });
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

export async function getStandaloneByToken(ctx: RequestContext, token: string) {
  if (!token || token.length < 16) throw new UnauthorizedError('invalid_token');
  const tokenHash = hashToken(token);
  const row = await ctx.prisma.form_access_token.findUnique({
    where: { tokenHash },
    include: {
      standalone: {
        include: {
          formDefinition: { select: { id: true, slug: true, name: true, version: true, fields: true, description: true } },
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
    standalone: { id: row.standalone.id, name: row.standalone.name, description: row.standalone.description },
    expiresAt: row.expiresAt,
  };
}

export async function submitStandalone(
  ctx: RequestContext,
  token: string,
  input: SubmitStandaloneInput,
  ip: string | null,
) {
  if (!token || token.length < 16) throw new UnauthorizedError('invalid_token');
  const tokenHash = hashToken(token);

  return ctx.prisma.$transaction(async (tx) => {
    const tok = await tx.form_access_token.findUnique({
      where: { tokenHash },
      include: { standalone: { select: { id: true, formDefinitionId: true, anonymousAllowed: true, status: true } } },
    });
    if (!tok) throw new UnauthorizedError('invalid_token');
    if (tok.consumedAt) throw new ConflictError('token_consumed');
    if (tok.expiresAt.getTime() < Date.now()) throw new UnauthorizedError('token_expired');
    if (tok.standalone.status !== 'active') throw new ConflictError('standalone_inactive');
    if (!tok.standalone.anonymousAllowed) throw new ForbiddenError('anonymous_not_allowed');

    // Consume token (single-use) BEFORE creating response so a race can't reuse it.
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

    // Fire-and-forget auto-routing alert. We don't await job state; the
    // worker is responsible for re-tries.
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
