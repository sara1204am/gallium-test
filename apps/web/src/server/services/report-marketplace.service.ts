import { prisma } from '@/server/prisma';
import { NotFoundError, ForbiddenError, ConflictError } from '@/server/http/errors';
import { enforceForUser } from '@/server/auth/acl';
import { nextIntegerVersion } from '@/server/reports/publish-template';

export interface ReportMarketplaceFilters {
  category?: string;
  tags?: string[];
  engine?: string;
  search?: string;
  excludeOwnerId?: string;
  cursor?: string;
  limit?: number;
}

/**
 * Caller identity for ACL enforcement (Casbin). Mirrors the `claims.sub` +
 * `claims.roles` pair the route handlers / RSC pages already hold.
 */
export interface MarketplaceAuth {
  userId: string;
  roles: string[];
}

/**
 * Template lifecycle (brief §15.1). Persisted as a VARCHAR column
 * (`report_template_v2.lifecycle_status`) — repo convention is String status
 * columns, not Prisma enums. Kept in sync with the legacy `isPublished`
 * boolean: `published`/`deprecated` ⇒ isPublished=true; `draft`/`in_review`
 * ⇒ isPublished=false. The approval transitions (in_review) and deprecation
 * UI land in later phases; this type + column are the foundation.
 */
export type ReportLifecycleStatus = 'draft' | 'in_review' | 'published' | 'deprecated';

/**
 * BL-06 — datasource portability (brief §15.2). A datasource needs
 * reconfiguration after import when it points at the SOURCE workspace's
 * internals (whitelisted query, own-DB Prisma query) or a same-origin/relative
 * REST/GraphQL endpoint. Static data and absolute (public) URLs are portable.
 */
interface RawDatasource {
  type?: string;
  url?: string;
}

function datasourceNeedsReconfig(ds: RawDatasource): boolean {
  if (ds.type === 'internal' || ds.type === 'prisma-query') return true;
  if (ds.type === 'rest-api' || ds.type === 'graphql') {
    const url = typeof ds.url === 'string' ? ds.url.trim() : '';
    // Relative / same-origin URLs target THIS app's internal APIs → not portable.
    if (url === '' || url.startsWith('/')) return true;
  }
  return false;
}

function classifyDatasources(raw: unknown): { requiresSetup: boolean; names: string[] } {
  if (!Array.isArray(raw)) return { requiresSetup: false, names: [] };
  const flagged = (raw as Array<RawDatasource & { name?: string; id?: string }>)
    .filter(datasourceNeedsReconfig)
    .map((ds) => ds.name ?? ds.id ?? ds.type ?? 'datasource');
  return { requiresSetup: flagged.length > 0, names: flagged };
}

// Fine-grained ACL lives in the service layer (auth-acl.md / brief §14), reusing
// the same `enforceForUser` helper the designer RSC uses. Read = browse/import
// (`report:marketplace`); publish/unpublish = `report:publish`.
async function requireMarketplaceRead(auth: MarketplaceAuth): Promise<void> {
  const allowed = await enforceForUser(prisma, auth.userId, auth.roles, 'report:marketplace', 'read');
  if (!allowed) throw new ForbiddenError('report:marketplace:read');
}

async function requirePublish(auth: MarketplaceAuth): Promise<void> {
  const allowed = await enforceForUser(prisma, auth.userId, auth.roles, 'report:publish', 'write');
  if (!allowed) throw new ForbiddenError('report:publish:write');
}

export async function listPublishedTemplates(filters: ReportMarketplaceFilters, auth: MarketplaceAuth) {
  await requireMarketplaceRead(auth);
  const { category, tags, engine, search, excludeOwnerId, cursor, limit = 24 } = filters;

  const rows = await prisma.reportTemplate.findMany({
    where: {
      // Backward-compatible visibility: still keyed off `isPublished` (so every
      // existing publish flow keeps surfacing templates) AND hides `deprecated`
      // ones from the catalog per §15.1 ("no aparece en búsquedas").
      isPublished: true,
      lifecycleStatus: { not: 'deprecated' },
      softDelete: false,
      ...(category ? { category } : {}),
      ...(engine ? { engine } : {}),
      ...(excludeOwnerId ? { ownerId: { not: excludeOwnerId } } : {}),
      ...(search ? { name: { contains: search, mode: 'insensitive' as const } } : {}),
      ...(tags && tags.length > 0 ? { tags: { hasSome: tags } } : {}),
    },
    select: {
      id: true, name: true, description: true, slug: true,
      category: true, tags: true, engine: true, thumbnail: true,
      ownerId: true, createdAt: true, datasources: true,
    },
    orderBy: { createdAt: 'desc' },
    take: limit + 1,
    ...(cursor ? { cursor: { id: cursor }, skip: 1 } : {}),
  });

  const hasMore = rows.length > limit;
  const items = hasMore ? rows.slice(0, limit) : rows;
  return { items, nextCursor: hasMore ? items[items.length - 1]?.id : undefined };
}

export async function publishReportTemplate(id: string, auth: MarketplaceAuth) {
  await requirePublish(auth);
  const tpl = await prisma.reportTemplate.findUnique({
    where: { id },
    select: { ownerId: true, softDelete: true },
  });
  if (!tpl || tpl.softDelete) throw new NotFoundError('template_not_found');
  if (tpl.ownerId !== auth.userId) throw new ForbiddenError('not_owner');

  return prisma.reportTemplate.update({
    where: { id },
    // Keep lifecycleStatus in sync with the legacy boolean (BL-03 invariant).
    data: { isPublished: true, lifecycleStatus: 'published', updatedAt: Date.now() / 1000 },
    select: { id: true, isPublished: true },
  });
}

export async function unpublishReportTemplate(id: string, auth: MarketplaceAuth) {
  await requirePublish(auth);
  const tpl = await prisma.reportTemplate.findUnique({
    where: { id },
    select: { ownerId: true, softDelete: true },
  });
  if (!tpl || tpl.softDelete) throw new NotFoundError('template_not_found');
  if (tpl.ownerId !== auth.userId) throw new ForbiddenError('not_owner');

  return prisma.reportTemplate.update({
    where: { id },
    // Unpublishing returns the template to draft (brief §15.1).
    data: { isPublished: false, lifecycleStatus: 'draft', updatedAt: Date.now() / 1000 },
    select: { id: true, isPublished: true },
  });
}

export async function importReportTemplate(sourceId: string, auth: MarketplaceAuth) {
  await requireMarketplaceRead(auth);
  const newOwnerId = auth.userId;
  // IDOR guard (BL-02): only templates actually listed in the marketplace
  // (published + not soft-deleted) may be cloned. `findFirst` lets us filter
  // on non-unique columns; a hit on an unpublished/private/other-user id now
  // returns null → NotFoundError instead of leaking the template.
  const source = await prisma.reportTemplate.findFirst({
    where: { id: sourceId, isPublished: true, softDelete: false },
    select: {
      name: true, description: true, category: true, tags: true, version: true,
      engine: true, canvasJson: true, datasources: true, parameters: true,
      thumbnail: true, requiresSignature: true, signatureReason: true,
      updatedAt: true,
    },
  });
  if (!source) throw new NotFoundError('template_not_found');

  const newId = crypto.randomUUID();
  const { requiresSetup, names: datasourcesToReconfigure } = classifyDatasources(source.datasources);

  const imported = await prisma.reportTemplate.create({
    data: {
      id: newId,
      name: `${source.name} (copy)`,
      description: source.description,
      slug: `template-${newId}`,
      category: source.category,
      tags: source.tags,
      version: source.version,
      engine: source.engine,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      canvasJson: source.canvasJson as any,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      datasources: source.datasources as any,
      // eslint-disable-next-line @typescript-eslint/no-explicit-any
      parameters: source.parameters as any,
      thumbnail: source.thumbnail,
      requiresSignature: source.requiresSignature,
      signatureReason: source.signatureReason,
      ownerId: newOwnerId,
      isPublished: false,
      lifecycleStatus: 'draft',
      // BL-05: provenance link back to the marketplace source.
      sourceTemplateId: sourceId,
      sourceVersion: source.version,
      sourceUpdatedAt: source.updatedAt,
      updatedAt: Date.now() / 1000,
    },
    select: { id: true, name: true },
  });

  return { ...imported, requiresDatasourceSetup: requiresSetup, datasourcesToReconfigure };
}

export async function getReportTemplateCategories() {
  const rows = await prisma.reportTemplate.groupBy({
    by: ['category'],
    where: { isPublished: true, lifecycleStatus: { not: 'deprecated' }, softDelete: false },
    _count: true,
    orderBy: { _count: { category: 'desc' } },
  });
  return rows.map((r) => ({ category: r.category, count: r._count }));
}

// ─── Lifecycle transitions (brief §15.1) ──────────────────────────────────────
//
// Additive model (per brief §14.1 + §15.1): direct publish stays available for
// holders of `report:publish` (publishReportTemplate above), AND an approval
// path exists for the en_revision state. State machine:
//
//   draft ──submit──▶ in_review ──approve──▶ published ──deprecate──▶ deprecated
//     ▲                   │                      ▲                        │
//     └──────reject───────┘                      └────────restore─────────┘
//
// `isPublished` is kept in sync as the legacy/back-compat boolean:
//   published/deprecated ⇒ true   ·   draft/in_review ⇒ false.
// Deprecated KEEPS isPublished=true so existing consumers (generate, Report-as-
// API, subscriptions, broadcasts) keep working while it drops out of the catalog.

async function loadForTransition(id: string) {
  const tpl = await prisma.reportTemplate.findFirst({
    where: { id, softDelete: false },
    select: { id: true, ownerId: true, lifecycleStatus: true, version: true, canvasJson: true },
  });
  if (!tpl) throw new NotFoundError('template_not_found');
  return tpl;
}

/** draft → in_review. Author-initiated (ownership required). */
export async function submitForReview(id: string, auth: MarketplaceAuth) {
  await requireMarketplaceRead(auth);
  const tpl = await loadForTransition(id);
  if (tpl.ownerId !== auth.userId) throw new ForbiddenError('not_owner');
  if (tpl.lifecycleStatus !== 'draft') throw new ConflictError('invalid_transition');
  return prisma.reportTemplate.update({
    where: { id },
    data: { lifecycleStatus: 'in_review', isPublished: false, updatedAt: Date.now() / 1000 },
    select: { id: true, lifecycleStatus: true, isPublished: true },
  });
}

/** in_review → published. Requires `report:publish`. Snapshots a version. */
export async function approveTemplate(id: string, auth: MarketplaceAuth) {
  await requirePublish(auth);
  const tpl = await loadForTransition(id);
  if (tpl.lifecycleStatus !== 'in_review') throw new ConflictError('invalid_transition');
  // Integer versioning, consistent with publish-template.ts: next = max(existing)+1,
  // and ReportTemplate.version is kept in sync with the new published snapshot.
  const existing = await prisma.reportTemplateVersion.findMany({ where: { templateId: id }, select: { version: true } });
  const version = nextIntegerVersion(existing.map((v) => v.version));
  await prisma.$transaction([
    prisma.reportTemplate.update({
      where: { id },
      data: { lifecycleStatus: 'published', isPublished: true, version, updatedAt: Date.now() / 1000 },
    }),
    prisma.reportTemplateVersion.create({
      data: {
        id: crypto.randomUUID(),
        templateId: id,
        version,
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        canvasJson: tpl.canvasJson as any,
        changelog: 'Approved & published from review',
        createdBy: auth.userId,
      },
    }),
  ]);
  return { id, lifecycleStatus: 'published' as const, isPublished: true };
}

/** in_review → draft. Requires `report:publish`. */
export async function rejectTemplate(id: string, auth: MarketplaceAuth) {
  await requirePublish(auth);
  const tpl = await loadForTransition(id);
  if (tpl.lifecycleStatus !== 'in_review') throw new ConflictError('invalid_transition');
  return prisma.reportTemplate.update({
    where: { id },
    data: { lifecycleStatus: 'draft', isPublished: false, updatedAt: Date.now() / 1000 },
    select: { id: true, lifecycleStatus: true, isPublished: true },
  });
}

/** published → deprecated. Requires `report:publish`. Keeps isPublished=true. */
export async function deprecateTemplate(id: string, auth: MarketplaceAuth) {
  await requirePublish(auth);
  const tpl = await loadForTransition(id);
  if (tpl.lifecycleStatus !== 'published') throw new ConflictError('invalid_transition');
  return prisma.reportTemplate.update({
    where: { id },
    // Stays functional (isPublished untouched) but hidden from the catalog.
    data: { lifecycleStatus: 'deprecated', updatedAt: Date.now() / 1000 },
    select: { id: true, lifecycleStatus: true, isPublished: true },
  });
}

/** deprecated → published. Requires `report:publish`. */
export async function restoreTemplate(id: string, auth: MarketplaceAuth) {
  await requirePublish(auth);
  const tpl = await loadForTransition(id);
  if (tpl.lifecycleStatus !== 'deprecated') throw new ConflictError('invalid_transition');
  return prisma.reportTemplate.update({
    where: { id },
    data: { lifecycleStatus: 'published', isPublished: true, updatedAt: Date.now() / 1000 },
    select: { id: true, lifecycleStatus: true, isPublished: true },
  });
}

// ─── BL-05: source-update detection + sync/ignore (brief §15.2) ───────────────

/**
 * For a set of imported copies, returns the ids whose SOURCE has a NEWER PUBLISHED
 * version than the copy recorded at import/sync time. Detection is keyed on the
 * source's published integer `version` (only `isPublished` sources count), so a
 * saved-but-unpublished draft edit on the source never notifies importers — it
 * mirrors end-user generation, which also renders the published snapshot, not the
 * draft. Batched — no N+1.
 */
export async function getSourceUpdates(
  copies: Array<{ id: string; sourceTemplateId?: string | null; sourceVersion?: string | null }>,
): Promise<Set<string>> {
  const linked = copies.filter((c) => c.sourceTemplateId);
  if (linked.length === 0) return new Set();
  const sources = await prisma.reportTemplate.findMany({
    where: { id: { in: linked.map((c) => c.sourceTemplateId as string) }, softDelete: false, isPublished: true },
    select: { id: true, version: true },
  });
  const sourceVersion = new Map(sources.map((s) => [s.id, parseInt(s.version, 10) || 0]));
  const updated = new Set<string>();
  for (const c of linked) {
    const srcVersion = sourceVersion.get(c.sourceTemplateId as string);
    if (srcVersion !== undefined && srcVersion > (parseInt(c.sourceVersion ?? '0', 10) || 0)) updated.add(c.id);
  }
  return updated;
}

async function loadImportedCopy(id: string, auth: MarketplaceAuth) {
  const copy = await prisma.reportTemplate.findFirst({
    where: { id, softDelete: false },
    select: { id: true, ownerId: true, sourceTemplateId: true, version: true },
  });
  if (!copy) throw new NotFoundError('template_not_found');
  if (copy.ownerId !== auth.userId) throw new ForbiddenError('not_owner');
  if (!copy.sourceTemplateId) throw new ConflictError('not_imported');
  return copy;
}

/**
 * Pull the source's current content into the imported copy (canvas, datasources,
 * parameters) and re-baseline the provenance markers. Destructive to local
 * edits — the UI confirms first. Owner-only. Snapshots a version.
 */
export async function syncImportedTemplate(id: string, auth: MarketplaceAuth) {
  await requireMarketplaceRead(auth);
  const copy = await loadImportedCopy(id, auth);
  const source = await prisma.reportTemplate.findFirst({
    where: { id: copy.sourceTemplateId as string, softDelete: false, isPublished: true },
    select: { canvasJson: true, datasources: true, parameters: true, version: true, updatedAt: true, publishedVersionId: true },
  });
  if (!source) throw new NotFoundError('source_not_found');

  // Pull the source's PUBLISHED snapshot, not its live draft, so unpublished
  // edits on the source never leak into the imported copy. Fall back to the
  // draft columns only for legacy sources whose publish predates the snapshot.
  const published = source.publishedVersionId
    ? await prisma.reportTemplateVersion.findUnique({ where: { id: source.publishedVersionId } })
    : null;
  const snapCanvas = published?.canvasJson ?? source.canvasJson;
  const snapDatasources = published?.datasources ?? source.datasources;
  const snapParameters = published?.parameters ?? source.parameters;

  // Integer versioning: the synced snapshot takes the next version for this copy
  // and ReportTemplate.version is kept in sync.
  const existing = await prisma.reportTemplateVersion.findMany({ where: { templateId: id }, select: { version: true } });
  const version = nextIntegerVersion(existing.map((v) => v.version));

  await prisma.$transaction([
    prisma.reportTemplate.update({
      where: { id },
      data: {
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        canvasJson: snapCanvas as any,
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        datasources: snapDatasources as any,
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        parameters: snapParameters as any,
        // Re-baseline provenance to the source's PUBLISHED version, so detection
        // (getSourceUpdates) won't re-flag until the source publishes again.
        sourceVersion: source.version,
        sourceUpdatedAt: source.updatedAt,
        version,
        updatedAt: Date.now() / 1000,
      },
    }),
    prisma.reportTemplateVersion.create({
      data: {
        id: crypto.randomUUID(),
        templateId: id,
        version,
        // eslint-disable-next-line @typescript-eslint/no-explicit-any
        canvasJson: snapCanvas as any,
        changelog: 'Synced from marketplace source',
        createdBy: auth.userId,
      },
    }),
  ]);
  return { id, synced: true };
}

/**
 * Dismiss the "source updated" notice without pulling changes: re-baseline the
 * copy's `sourceUpdatedAt` to the source's current value so it stops notifying
 * until the NEXT source change. Owner-only.
 */
export async function dismissSourceUpdate(id: string, auth: MarketplaceAuth) {
  await requireMarketplaceRead(auth);
  const copy = await loadImportedCopy(id, auth);
  const source = await prisma.reportTemplate.findFirst({
    where: { id: copy.sourceTemplateId as string, softDelete: false, isPublished: true },
    select: { updatedAt: true, version: true },
  });
  if (!source) throw new NotFoundError('source_not_found');
  // Re-baseline to the source's current PUBLISHED version so the notice stays
  // dismissed until the source publishes a newer version (consistent with
  // getSourceUpdates' version-based detection).
  return prisma.reportTemplate.update({
    where: { id },
    data: { sourceUpdatedAt: source.updatedAt, sourceVersion: source.version },
    select: { id: true },
  });
}
