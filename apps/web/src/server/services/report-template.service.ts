import { z } from 'zod';
import { prisma } from '@/server/prisma';
import { NotFoundError, ForbiddenError, ConflictError, ValidationError } from '@/server/http/errors';
import { effectiveTemplateParameters } from '@/server/reports/template-parameters';
import { getTemplateActivity } from '@/server/reports/template-activity.service';
import { thumbElements } from '@/server/reports/thumb-elements';
import { publishTemplateVersion } from '@/server/reports/publish-template';
import { buildParamsValidator } from '@/server/reports/params-validator';
import { verifyApiKey } from '@/server/services/report-api-key.service';
import { isReportPublisher, type ReportAuth } from '@/server/services/report-acl.service';
import type { CanvasState, Datasource, ParameterDef } from '@ga10/shared';

/**
 * Throw `ForbiddenError` unless the caller owns the template or holds the
 * report-publisher capability (Casbin `report:publish` write). Centralizes the
 * admin-override-or-owner check shared by the per-template routes.
 */
async function assertOwnerOrPublisher(ownerId: string, auth: ReportAuth): Promise<void> {
  const isAdmin = await isReportPublisher(auth);
  if (!isAdmin && ownerId !== auth.userId) throw new ForbiddenError('not_your_template');
}

// Service layer for `report_template` (v2) CRUD used by the picker, the create
// button and the datasource wizard. Keeps all Prisma access out of the route
// handlers (server-layer.md: controllers never import Prisma).

type CreateData = Parameters<typeof prisma.reportTemplate.create>[0]['data'];

const DEFAULT_CANVAS = {
  schemaVersion: 1,
  pages: [
    {
      id: 'page-1',
      size: 'A4',
      orientation: 'portrait',
      margins: { top: 36, right: 36, bottom: 36, left: 36 },
      elements: [],
    },
  ],
  selectedPageId: 'page-1',
  selectedElementIds: [],
};

/**
 * Picker used by the subscription/broadcast wizards. Brief §15.2 model:
 * you schedule/broadcast templates you OWN (your own + imported copies).
 * Others' published templates are discovered/imported via the Marketplace,
 * not consumed directly here.
 */
export function listOwnedTemplates(userId: string) {
  return prisma.reportTemplate.findMany({
    where: { ownerId: userId, softDelete: false },
    select: { id: true, name: true, slug: true, category: true },
    orderBy: { name: 'asc' },
  });
}

/** Create a blank template owned by `userId`. Returns `{ id, name }`. */
export function createBlankTemplate(userId: string, name: string) {
  const newId = crypto.randomUUID();
  return prisma.reportTemplate.create({
    data: {
      id: newId,
      name,
      slug: `template-${newId}`,
      category: 'general',
      tags: [],
      version: '1',
      engine: 'auto',
      canvasJson: DEFAULT_CANVAS as unknown as CreateData['canvasJson'],
      datasources: [],
      parameters: [],
      ownerId: userId,
      updatedAt: Date.now() / 1000,
    },
    select: { id: true, name: true },
  });
}

/**
 * Brief §15.2: you can only schedule/broadcast templates you OWN (your own +
 * imported copies). Returns the matched `{ id }` or `null`; callers throw the
 * route-appropriate error on `null`.
 */
export function findOwnedTemplate(userId: string, templateId: string) {
  return prisma.reportTemplate.findFirst({
    where: { id: templateId, ownerId: userId, softDelete: false },
    select: { id: true },
  });
}

/** [WIZ-EPIC] Create a template from the datasource-wizard payload. */
export function createWizardTemplate(
  userId: string,
  input: { name: string; description?: string; canvasJson?: unknown; datasource?: unknown; blankCanvas: unknown },
) {
  const newId = crypto.randomUUID();
  const datasources = (input.datasource ? [input.datasource] : []) as unknown as Datasource[];
  return prisma.reportTemplate.create({
    data: {
      id: newId,
      name: input.name.trim(),
      description: input.description,
      slug: `template-${newId}`,
      category: 'general',
      tags: [],
      version: '1',
      engine: 'auto',
      canvasJson: (input.canvasJson ?? input.blankCanvas) as CreateData['canvasJson'],
      datasources: datasources as unknown as CreateData['datasources'],
      // Derived from each datasource's declared params + the intrinsic params of
      // any internal whitelisted query, so the generation prompt (which reads
      // template.parameters) matches what the query needs.
      parameters: effectiveTemplateParameters(datasources) as unknown as CreateData['parameters'],
      ownerId: userId,
      updatedAt: Date.now() / 1000,
    },
    select: { id: true, name: true },
  });
}

/**
 * Template name + datasources + EFFECTIVE declared parameters (column UNION each
 * datasource's params + intrinsic query params) so wizards prompt for everything
 * the report actually needs. Throws if absent.
 */
export async function getTemplateForParams(id: string, auth: ReportAuth) {
  const template = await prisma.reportTemplate.findFirst({
    where: { id, softDelete: false },
    select: { id: true, name: true, datasources: true, parameters: true, ownerId: true, isPublished: true },
  });
  if (!template) throw new NotFoundError(`Template ${id}`);

  // RPT-P2-004: a published template's params/datasources are readable by any
  // authenticated user (needed to generate it); an unpublished draft's config is
  // owner-or-publisher only — otherwise any viewer could read another tenant's
  // datasources/queryKey/parameters.
  if (!template.isPublished) await assertOwnerOrPublisher(template.ownerId, auth);

  const datasources = (template.datasources as unknown as Datasource[]) ?? [];
  const parameters = effectiveTemplateParameters(datasources, (template.parameters as unknown as ParameterDef[]) ?? []);
  return { id: template.id, name: template.name, datasources: template.datasources, parameters };
}

/** Soft-delete a template. Owner-or-publisher only. Throws if absent/forbidden. */
export async function softDeleteTemplate(id: string, auth: ReportAuth) {
  const template = await prisma.reportTemplate.findFirst({
    where: { id, softDelete: false },
    select: { id: true, ownerId: true },
  });
  if (!template) throw new NotFoundError(`Template ${id}`);
  await assertOwnerOrPublisher(template.ownerId, auth);

  await prisma.reportTemplate.update({
    where: { id },
    data: { softDelete: true, updatedAt: Date.now() / 1000 },
  });
}

/**
 * Generation + signature activity rows for a template. Owner-or-publisher only
 * (it exposes who generated each report). Throws if absent/forbidden.
 */
export async function getTemplateActivityForUser(id: string, auth: ReportAuth) {
  const template = await prisma.reportTemplate.findFirst({
    where: { id, softDelete: false },
    select: { id: true, ownerId: true },
  });
  if (!template) throw new NotFoundError(`Template ${id}`);
  await assertOwnerOrPublisher(template.ownerId, auth);

  return getTemplateActivity(id);
}

/**
 * Slim page-0 elements for the templates-list thumbnail (own or any published
 * template, mirroring generation access). Returns `null` when not found.
 */
export async function getTemplateThumbnailElements(id: string, userId: string) {
  const tpl = await prisma.reportTemplate.findFirst({
    where: { id, softDelete: false, OR: [{ ownerId: userId }, { isPublished: true }] },
    select: { canvasJson: true },
  });
  if (!tpl) return null;
  return thumbElements(tpl.canvasJson);
}

/**
 * Publish or unpublish a template. Owner-or-publisher only. Publishing snapshots
 * the draft into a new integer version (shared with the designer publish);
 * unpublishing reverts to draft (snapshots stay as history). A template in
 * `in_review` must go through approve/reject — direct publish is a conflict.
 */
export async function setTemplatePublished(id: string, auth: ReportAuth, isPublished: boolean): Promise<void> {
  const template = await prisma.reportTemplate.findFirst({
    where: { id, softDelete: false },
    select: { id: true, ownerId: true, canvasJson: true, version: true, lifecycleStatus: true },
  });
  if (!template) throw new NotFoundError(`Template ${id}`);
  await assertOwnerOrPublisher(template.ownerId, auth);

  // D4: while a template is in_review it must go through approve/reject — no
  // direct-publish bypass of the review it was submitted to.
  if (isPublished && template.lifecycleStatus === 'in_review') {
    throw new ConflictError('use_approval_flow');
  }

  if (isPublished) {
    await publishTemplateVersion(prisma, { templateId: id, userId: auth.userId, changelog: 'Published from templates list' });
  } else {
    await prisma.reportTemplate.update({
      where: { id },
      data: { isPublished: false, lifecycleStatus: 'draft', updatedAt: Date.now() / 1000 },
    });
  }
}

/** Public lookup by slug: a published template's id + name + declared params. */
export async function getPublishedTemplateBySlug(slug: string) {
  const template = await prisma.reportTemplate.findFirst({
    where: { slug, isPublished: true },
    select: { id: true, name: true, parameters: true },
  });
  if (!template) throw new NotFoundError('template_not_found');
  return { templateId: template.id, name: template.name, parameters: template.parameters };
}

/**
 * v1 API metadata for a published template (API-key authenticated). No queue
 * dependency, so the meta route stays light.
 */
export async function getV1TemplateMeta(fullKey: string, slug: string) {
  await verifyApiKey(fullKey, slug);

  const template = await prisma.reportTemplate.findFirst({
    where: { slug, isPublished: true },
    select: {
      id: true,
      name: true,
      slug: true,
      description: true,
      parameters: true,
      versions: { orderBy: { createdAt: 'desc' }, take: 1, select: { version: true, createdAt: true } },
    },
  });
  if (!template) throw new NotFoundError(`Template slug:${slug}`);

  const latestVersion = template.versions[0] ?? null;
  return {
    id: template.id,
    name: template.name,
    slug: template.slug,
    description: template.description,
    version: latestVersion?.version ?? null,
    versionCreatedAt: latestVersion?.createdAt ?? null,
    parameters: (template.parameters as unknown as ParameterDef[]) ?? [],
  };
}

/**
 * v1 API preview data (API-key authenticated): the page summary + validated
 * params the preview route renders into HTML. Throws on bad params / not found.
 */
export async function getV1PreviewData(fullKey: string, slug: string, rawParams: Record<string, unknown>) {
  await verifyApiKey(fullKey, slug);

  const template = await prisma.reportTemplate.findFirst({
    where: { slug, isPublished: true },
    include: { versions: { orderBy: { createdAt: 'desc' }, take: 1 } },
  });
  if (!template) throw new NotFoundError(`Template slug:${slug}`);

  const version = template.versions[0];
  if (!version) throw new NotFoundError('no_template_version');

  const paramDefs = (template.parameters as unknown as ParameterDef[]) ?? [];
  let parsedParams: Record<string, unknown>;
  try {
    parsedParams = buildParamsValidator(paramDefs).parse(rawParams) as Record<string, unknown>;
  } catch (e) {
    if (e instanceof z.ZodError) throw new ValidationError({ code: 'invalid_params', issues: e.issues });
    throw e;
  }

  const canvas = version.canvasJson as unknown as CanvasState;
  return {
    name: template.name,
    slug: template.slug,
    pages: canvas.pages.map((p) => ({ elementCount: p.elements.length })),
    params: parsedParams,
  };
}
