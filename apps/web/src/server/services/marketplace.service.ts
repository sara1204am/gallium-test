// Form Marketplace service.
// Owns: publishing a form_definition as a marketplace listing (with AI signal
// generation), scope-based assignments with version pinning, and .ga10form
// JSON export/import. ACL: `form:*` for browse, `form:update` for publish/assign,
// `form:create` for import.

import type { RequestContext } from '../http/context';
import {
  BadRequestError,
  ConflictError,
  ForbiddenError,
  NotFoundError,
} from '../http/errors';
import { enforce as aclEnforce } from '../auth/acl';
import { llm } from '../ai/client';
import * as publishPrompt from '../ai/prompts/marketplace-publish';
import * as dedupePrompt from '../ai/prompts/marketplace-dedupe';
import type {
  AssignListingInput,
  Ga10FormPayload,
  ImportListingInput,
  ListMarketplaceQuery,
  PublishListingInput,
} from '../http/schemas/marketplace';

interface FieldShape { name: string; type: string; label?: string; required?: boolean }

const DEDUPE_OVERLAP_THRESHOLD = 0.7;
const SCHEMA_VERSION = 1;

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

function fieldsFromJson(fields: unknown): FieldShape[] {
  if (!Array.isArray(fields)) return [];
  return fields.flatMap((f) => {
    if (!f || typeof f !== 'object') return [];
    const o = f as Record<string, unknown>;
    if (typeof o.name !== 'string' || typeof o.type !== 'string') return [];
    return [{
      name: o.name,
      type: o.type,
      label: typeof o.label === 'string' ? o.label : undefined,
      required: typeof o.required === 'boolean' ? o.required : undefined,
    }];
  });
}

// ─── browse ──────────────────────────────────────────────────────────────────

export async function listMarketplace(
  ctx: RequestContext,
  roles: string[],
  query: ListMarketplaceQuery,
) {
  if (!(await aclEnforce(roles, 'form:*', 'read'))) throw new ForbiddenError('forbidden');

  const where: import('@prisma/client').Prisma.form_marketplaceWhereInput = {
    status: query.status ?? 'active',
    ...(query.tag ? { tags: { has: query.tag } } : {}),
    ...(query.q
      ? {
          OR: [
            { title: { contains: query.q, mode: 'insensitive' } },
            { summary: { contains: query.q, mode: 'insensitive' } },
          ],
        }
      : {}),
  };

  return ctx.prisma.form_marketplace.findMany({
    where,
    select: {
      id: true,
      title: true,
      summary: true,
      tags: true,
      status: true,
      publishedVersion: true,
      aiQualityScore: true,
      aiGapsJson: true,
      aiDuplicateOf: true,
      createdAt: true,
      formDefinition: { select: { id: true, slug: true, name: true, version: true } },
      _count: { select: { assignments: true } },
    },
    orderBy: { createdAt: 'desc' },
    take: query.take,
  });
}

export async function getListing(ctx: RequestContext, roles: string[], id: string) {
  if (!(await aclEnforce(roles, 'form:*', 'read'))) throw new ForbiddenError('forbidden');
  const listing = await ctx.prisma.form_marketplace.findUnique({
    where: { id },
    include: {
      formDefinition: { select: { id: true, slug: true, name: true, version: true, fields: true, description: true } },
      assignments: { select: { id: true, scopeKind: true, scopeValue: true, pinnedVersion: true, createdAt: true } },
      duplicateOf: { select: { id: true, title: true } },
    },
  });
  if (!listing) throw new NotFoundError('listing_not_found');
  return { ...listing, upgradeAvailable: anyAssignmentNeedsUpgrade(listing.publishedVersion, listing.assignments) };
}

function anyAssignmentNeedsUpgrade(currentVer: number, assignments: { pinnedVersion: number }[]): boolean {
  return assignments.some((a) => a.pinnedVersion < currentVer);
}

// ─── publish ─────────────────────────────────────────────────────────────────

export async function publishListing(
  ctx: RequestContext,
  roles: string[],
  input: PublishListingInput,
) {
  if (!(await aclEnforce(roles, 'form:*', 'update'))) throw new ForbiddenError('forbidden');

  const form = await ctx.prisma.form_definition.findFirst({
    where: { id: input.formDefinitionId, softDelete: false },
    select: { id: true, slug: true, name: true, version: true, fields: true },
  });
  if (!form) throw new NotFoundError('form_not_found');

  const existing = await ctx.prisma.form_marketplace.findUnique({
    where: { formDefinitionId_publishedVersion: { formDefinitionId: form.id, publishedVersion: form.version } },
    select: { id: true },
  });
  if (existing) throw new ConflictError('listing_for_this_version_already_exists');

  const fields = fieldsFromJson(form.fields);

  let tags: string[] = [];
  let summary = input.summary ?? '';
  let qualityScore: number | null = null;
  let gaps: string[] = [];
  let workflowSignal = 0;
  let duplicateOf: string | null = null;

  if (!input.skipAi) {
    const t0 = Date.now();
    const publishRes = await llm().complete({
      system: publishPrompt.systemPrompt,
      user: publishPrompt.userPrompt({ formCode: form.slug, name: form.name, fields }),
      json: true,
      maxTokens: 600,
    });
    const parsed = publishPrompt.responseSchema.safeParse(tryExtractJson(publishRes.text));
    if (parsed.success) {
      tags = parsed.data.tags;
      summary = input.summary ?? parsed.data.summary;
      qualityScore = parsed.data.qualityScore;
      gaps = parsed.data.gaps;
      workflowSignal = parsed.data.workflowSignal;
    } else {
      ctx.logger.warn({ feature: 'marketplace-publish' }, 'AI publish signals: invalid JSON; falling back to empty signals');
    }
    ctx.logger.info({ feature: 'marketplace-publish', durMs: Date.now() - t0, tags: tags.length }, 'marketplace: publish signals');

    // Duplicate detection — only run when catalogue is non-empty.
    const catalogue = await ctx.prisma.form_marketplace.findMany({
      where: { status: 'active' },
      select: { id: true, title: true, tags: true, formDefinition: { select: { fields: true } } },
      take: 30,
      orderBy: { createdAt: 'desc' },
    });
    if (catalogue.length > 0) {
      const dedupeRes = await llm().complete({
        system: dedupePrompt.systemPrompt,
        user: dedupePrompt.userPrompt({
          candidate: { name: form.name, fields: fields.map((f) => ({ name: f.name, type: f.type })) },
          catalogue: catalogue.map((c) => ({
            id: c.id,
            title: c.title,
            tags: c.tags,
            fields: fieldsFromJson(c.formDefinition.fields).map((f) => ({ name: f.name, type: f.type })),
          })),
        }),
        json: true,
        maxTokens: 200,
      });
      const dParsed = dedupePrompt.responseSchema.safeParse(tryExtractJson(dedupeRes.text));
      if (dParsed.success && dParsed.data.match && dParsed.data.overlap >= DEDUPE_OVERLAP_THRESHOLD) {
        duplicateOf = dParsed.data.match;
      }
    }
  }

  // biome-ignore lint/style/noNonNullAssertion: route handler injects user
  const userId = ctx.user!.id;

  return ctx.prisma.form_marketplace.create({
    data: {
      formDefinitionId: form.id,
      title: input.title ?? form.name,
      summary: summary || null,
      tags,
      publishedVersion: form.version,
      publishedBy: userId,
      status: 'active',
      aiQualityScore: qualityScore,
      aiDuplicateOf: duplicateOf,
      aiGapsJson: gaps,
      aiWorkflowJson: { signal: workflowSignal },
      updatedAt: Date.now(),
    },
  });
}

// ─── assign ──────────────────────────────────────────────────────────────────

export async function assignListing(
  ctx: RequestContext,
  roles: string[],
  listingId: string,
  input: AssignListingInput,
) {
  if (!(await aclEnforce(roles, 'form:*', 'update'))) throw new ForbiddenError('forbidden');

  const listing = await ctx.prisma.form_marketplace.findUnique({
    where: { id: listingId },
    select: { id: true, publishedVersion: true, status: true },
  });
  if (!listing) throw new NotFoundError('listing_not_found');
  if (listing.status !== 'active') throw new ConflictError('listing_inactive');

  const pinned = input.pinnedVersion ?? listing.publishedVersion;
  if (pinned > listing.publishedVersion) throw new BadRequestError('pinned_version_in_future');

  // biome-ignore lint/style/noNonNullAssertion: route handler injects user
  const userId = ctx.user!.id;
  // Postgres treats NULLs as distinct in composite uniques, so we'd get
  // duplicate "global" rows. Sentinel '' for global keeps upserts unambiguous.
  const scopeValue = input.scopeKind === 'global' ? '' : (input.scopeValue ?? '');
  if (input.scopeKind !== 'global' && !scopeValue) throw new BadRequestError('scope_value_required');

  const existing = await ctx.prisma.form_assignment.findFirst({
    where: { marketplaceId: listing.id, scopeKind: input.scopeKind, scopeValue },
    select: { id: true },
  });
  if (existing) {
    return ctx.prisma.form_assignment.update({
      where: { id: existing.id },
      data: { pinnedVersion: pinned, assignedBy: userId, updatedAt: Date.now() },
    });
  }
  return ctx.prisma.form_assignment.create({
    data: {
      marketplaceId: listing.id,
      scopeKind: input.scopeKind,
      scopeValue,
      pinnedVersion: pinned,
      assignedBy: userId,
      updatedAt: Date.now(),
    },
  });
}

// ─── export / import ─────────────────────────────────────────────────────────

export async function exportListing(
  ctx: RequestContext,
  roles: string[],
  id: string,
): Promise<Ga10FormPayload> {
  if (!(await aclEnforce(roles, 'form:*', 'read'))) throw new ForbiddenError('forbidden');

  const listing = await ctx.prisma.form_marketplace.findUnique({
    where: { id },
    include: {
      formDefinition: {
        select: {
          slug: true, name: true, description: true, version: true, fields: true,
          fieldConfigs: { select: { fieldName: true, blocksJson: true, nlJson: true, meta: true } },
        },
      },
    },
  });
  if (!listing) throw new NotFoundError('listing_not_found');

  const workflow = (listing.aiWorkflowJson as { signal?: number } | null) ?? null;
  return {
    schemaVersion: SCHEMA_VERSION,
    listing: {
      title: listing.title,
      summary: listing.summary ?? undefined,
      tags: listing.tags,
      qualityScore: listing.aiQualityScore ?? undefined,
      gaps: Array.isArray(listing.aiGapsJson) ? (listing.aiGapsJson as string[]) : undefined,
      workflowSignal: workflow?.signal,
    },
    form: {
      slug: listing.formDefinition.slug,
      name: listing.formDefinition.name,
      description: listing.formDefinition.description,
      version: listing.formDefinition.version,
      fields: Array.isArray(listing.formDefinition.fields)
        ? (listing.formDefinition.fields as Record<string, unknown>[])
        : [],
    },
    fieldConfigs: listing.formDefinition.fieldConfigs.map((c) => ({
      fieldName: c.fieldName,
      blocks: (c.blocksJson ?? {}) as Record<string, unknown>,
      nl: (c.nlJson ?? {}) as Record<string, unknown>,
      meta: (c.meta ?? {}) as Record<string, unknown>,
    })),
  };
}

export async function importListing(
  ctx: RequestContext,
  roles: string[],
  input: ImportListingInput,
) {
  if (!(await aclEnforce(roles, 'form:*', 'update'))) throw new ForbiddenError('forbidden');

  const { payload, forceNewSlug } = input;
  // biome-ignore lint/style/noNonNullAssertion: route handler injects user
  const userId = ctx.user!.id;

  let targetSlug = payload.form.slug;
  if (await ctx.prisma.form_definition.findUnique({ where: { slug: targetSlug }, select: { id: true } })) {
    if (!forceNewSlug) throw new ConflictError(`slug_taken: ${targetSlug}`);
    targetSlug = `${payload.form.slug}-imported-${Date.now().toString(36)}`;
  }

  return ctx.prisma.$transaction(async (tx) => {
    const form = await tx.form_definition.create({
      data: {
        slug: targetSlug,
        name: payload.form.name,
        description: payload.form.description ?? null,
        version: payload.form.version,
        fields: payload.form.fields as object,
        status: 'active',
        updatedAt: Date.now(),
      },
    });

    for (const cfg of payload.fieldConfigs) {
      await tx.form_field_config.create({
        data: {
          formDefinitionId: form.id,
          fieldName: cfg.fieldName,
          blocksJson: cfg.blocks as object,
          nlJson: (cfg.nl ?? {}) as object,
          meta: (cfg.meta ?? {}) as object,
          updatedAt: Date.now(),
        },
      });
    }

    const listing = await tx.form_marketplace.create({
      data: {
        formDefinitionId: form.id,
        title: payload.listing.title,
        summary: payload.listing.summary ?? null,
        tags: payload.listing.tags,
        publishedVersion: form.version,
        publishedBy: userId,
        status: 'active',
        aiQualityScore: payload.listing.qualityScore ?? null,
        aiGapsJson: (payload.listing.gaps ?? []) as object,
        aiWorkflowJson: { signal: payload.listing.workflowSignal ?? 0 } as object,
        updatedAt: Date.now(),
      },
    });

    return { form, listing };
  });
}
