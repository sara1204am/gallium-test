import type { CatalogChangedEvent } from '@ga10/shared';
import type { RequestContext } from '../http/context';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '../http/errors';
import { getRuntimeValue } from '../system-settings/runtime';
import { enforce } from '../auth/acl';
import {
  findAllCatalogs,
  findCatalogById,
  findCatalogByCode,
  checkCatalogCodeExists,
  createCatalog,
  updateCatalog,
  softDeleteCatalog,
  addCatalogDependency,
  removeCatalogDependency,
  reorderCatalogTree,
  findCatalogOverlap,
  findItemsByCatalog,
  findItemById,
  checkItemCodeExists,
  createItem,
  updateItem,
  softDeleteItem,
  type CatalogRow,
  type CatalogItemRow,
} from '../repositories/catalog.repository';
import { catalogTranslateField } from './catalog-ai.service';

export type { CatalogRow, CatalogItemRow };

// ─── ACL helpers ─────────────────────────────────────────────────────────────

async function requireCatalogRead(ctx: RequestContext): Promise<void> {
  if (!ctx.user) throw new ForbiddenError();
  // catalog:* read is granted to all authenticated roles per PERMISSIONS_MATRIX
}

async function requireCatalogWrite(ctx: RequestContext): Promise<void> {
  if (!ctx.user) throw new ForbiddenError();
  const can = await enforce(ctx.user.roles, 'catalog:*', 'write');
  if (!can) throw new ForbiddenError('catalog_write_denied');
}

async function requireCatalogAdmin(ctx: RequestContext): Promise<void> {
  if (!ctx.user) throw new ForbiddenError();
  const can = await enforce(ctx.user.roles, 'catalog:*', 'admin');
  if (!can) throw new ForbiddenError('catalog_admin_denied');
}

// ─── Change broadcast ──────────────────────────────────────────────────────────

/**
 * Notify connected clients (via the worker's catalog-broadcast bridge) that
 * catalog reference-data changed, so they invalidate their persisted cache.
 * Fire-and-forget — a pub/sub hiccup must never fail or block the mutation.
 * Channel `catalog:changed:<scope>`: 'global' fans out to everyone, an office
 * id only to that office.
 */
export function publishCatalogChanged(ctx: RequestContext, payload: CatalogChangedEvent): void {
  const scope = payload.scope && payload.scope.length > 0 ? payload.scope : 'global';
  // Fully fire-and-forget: a missing/unavailable Redis (e.g. a mocked ctx in unit
  // tests) or a pub/sub hiccup must never throw or fail the mutation. The
  // try/catch covers a synchronous failure (publish not a function); the .catch
  // covers an async rejection.
  try {
    ctx.redis
      .publish(`catalog:changed:${scope}`, JSON.stringify({ ...payload, scope }))
      .catch((err: unknown) => ctx.logger.warn({ err }, 'catalog publish failed'));
  } catch (err) {
    ctx.logger.warn({ err }, 'catalog publish failed');
  }
}

// ─── Structural dependency mirroring ───────────────────────────────────────────

/**
 * Mirror the structural tree parent (`parentCatalogId`) into the runtime
 * `catalog_dependency` DAG used by cascading selects. Removes the old edge
 * (if any) and adds the new one (if any, and not self-referential).
 */
async function syncStructuralDependency(
  ctx: RequestContext,
  childId: string,
  oldParentId: string | null,
  newParentId: string | null,
): Promise<void> {
  if (oldParentId === newParentId) return;
  if (oldParentId) {
    await removeCatalogDependency(ctx.prisma, childId, oldParentId);
  }
  if (newParentId && newParentId !== childId) {
    await addCatalogDependency(ctx.prisma, childId, newParentId);
  }
}

// ─── Catalog CRUD ─────────────────────────────────────────────────────────────

export async function listCatalogsService(ctx: RequestContext): Promise<CatalogRow[]> {
  await requireCatalogRead(ctx);
  const cacheKey = ctx.qc.key('catalog', {});
  // Configurable TTL (D8): falls back to QC_TTL.catalog (600 s) when unset.
  const ttl = await getRuntimeValue(ctx, 'cache_ttl_catalog');
  return ctx.qc.wrap(cacheKey, ttl, () => findAllCatalogs(ctx.prisma));
}

export async function getCatalogService(
  ctx: RequestContext,
  id: string,
): Promise<CatalogRow> {
  await requireCatalogRead(ctx);
  const row = await findCatalogById(ctx.prisma, id);
  if (!row) throw new NotFoundError(`Catalog ${id} not found`);
  return row;
}

export async function getCatalogByCodeService(
  ctx: RequestContext,
  code: string,
): Promise<CatalogRow> {
  await requireCatalogRead(ctx);
  const row = await findCatalogByCode(ctx.prisma, code);
  if (!row) throw new NotFoundError(`Catalog "${code}" not found`);
  return row;
}

export interface CatalogCreateInput {
  code: string;
  name?: string;
  nameTranslations?: Record<string, string>;
  description?: string;
  descriptionTranslations?: Record<string, string>;
  officeId?: string;
  parentCatalogId?: string | null;
  sortOrder?: number;
  icon?: string | null;
  sourceLang?: string;
}

export async function createCatalogService(
  ctx: RequestContext,
  input: CatalogCreateInput,
): Promise<CatalogRow> {
  await requireCatalogAdmin(ctx);
  if (await checkCatalogCodeExists(ctx.prisma, input.code)) {
    throw new ConflictError('catalog_code_taken');
  }

  const { sourceLang, ...dbInput } = input;

  // Auto-translate via AI if sourceLang is provided and translations are missing
  if (sourceLang && dbInput.name && !dbInput.nameTranslations) {
    try {
      const targetLocales = getTargetLocales(sourceLang);
      dbInput.nameTranslations = await catalogTranslateField(ctx, {
        text: dbInput.name,
        sourceLang,
        targetLocales,
        field: 'name',
        context: `catalog:${dbInput.code}`,
      });
    } catch (e) {
      ctx.logger.warn({ err: e }, 'catalog.create: AI name translation failed, continuing without');
    }
  }

  if (sourceLang && dbInput.description && !dbInput.descriptionTranslations) {
    try {
      const targetLocales = getTargetLocales(sourceLang);
      dbInput.descriptionTranslations = await catalogTranslateField(ctx, {
        text: dbInput.description,
        sourceLang,
        targetLocales,
        field: 'description',
        context: `catalog:${dbInput.code}`,
      });
    } catch (e) {
      ctx.logger.warn({ err: e }, 'catalog.create: AI description translation failed, continuing without');
    }
  }

  const row = await createCatalog(ctx.prisma, dbInput);
  if (input.parentCatalogId) {
    await syncStructuralDependency(ctx, row.id, null, input.parentCatalogId);
  }
  ctx.logger.info({ id: row.id, code: row.code }, 'catalog.create');
  ctx.qc.invalidate('catalog').catch((err) => ctx.logger.warn({ err }, 'qc.invalidate failed'));
  publishCatalogChanged(ctx, { catalogId: row.id, code: row.code, scope: row.officeId ?? 'global', reason: 'create' });
  return row;
}

export interface CatalogUpdateInput {
  name?: string;
  nameTranslations?: Record<string, string>;
  description?: string;
  descriptionTranslations?: Record<string, string>;
  officeId?: string | null;
  parentCatalogId?: string | null;
  sortOrder?: number;
  icon?: string | null;
  sourceLang?: string;
}

export async function updateCatalogService(
  ctx: RequestContext,
  id: string,
  input: CatalogUpdateInput,
): Promise<CatalogRow> {
  await requireCatalogAdmin(ctx);
  const existing = await findCatalogById(ctx.prisma, id);
  if (!existing) throw new NotFoundError(`Catalog ${id} not found`);
  const oldParent = existing.parentCatalogId;

  const { sourceLang, ...dbInput } = input;

  // Auto-translate new name text via AI
  if (sourceLang && dbInput.name && !dbInput.nameTranslations) {
    try {
      const targetLocales = getTargetLocales(sourceLang);
      dbInput.nameTranslations = await catalogTranslateField(ctx, {
        text: dbInput.name,
        sourceLang,
        targetLocales,
        field: 'name',
        context: `catalog:${existing.code}`,
      });
    } catch (e) {
      ctx.logger.warn({ err: e }, 'catalog.update: AI name translation failed');
    }
  }

  if (sourceLang && dbInput.description && !dbInput.descriptionTranslations) {
    try {
      const targetLocales = getTargetLocales(sourceLang);
      dbInput.descriptionTranslations = await catalogTranslateField(ctx, {
        text: dbInput.description,
        sourceLang,
        targetLocales,
        field: 'description',
        context: `catalog:${existing.code}`,
      });
    } catch (e) {
      ctx.logger.warn({ err: e }, 'catalog.update: AI description translation failed');
    }
  }

  const row = await updateCatalog(ctx.prisma, id, dbInput);
  if ('parentCatalogId' in input) {
    await syncStructuralDependency(ctx, id, oldParent, input.parentCatalogId ?? null);
  }
  ctx.logger.info({ id, changes: Object.keys(input) }, 'catalog.update');
  ctx.qc.invalidate('catalog').catch((err) => ctx.logger.warn({ err }, 'qc.invalidate failed'));
  publishCatalogChanged(ctx, { catalogId: row.id, code: row.code, scope: row.officeId ?? 'global', reason: 'update' });
  return row;
}

export async function deleteCatalogService(
  ctx: RequestContext,
  id: string,
): Promise<void> {
  await requireCatalogAdmin(ctx);
  const existing = await findCatalogById(ctx.prisma, id);
  if (!existing) throw new NotFoundError(`Catalog ${id} not found`);
  await softDeleteCatalog(ctx.prisma, id);
  ctx.qc.invalidate('catalog').catch((err) => ctx.logger.warn({ err }, 'qc.invalidate failed'));
  publishCatalogChanged(ctx, { catalogId: id, code: existing.code, scope: existing.officeId ?? 'global', reason: 'delete' });
  ctx.logger.info({ id }, 'catalog.softDelete');
}

// ─── Dependency management ────────────────────────────────────────────────────

export async function addDependencyService(
  ctx: RequestContext,
  childId: string,
  parentId: string,
): Promise<void> {
  await requireCatalogAdmin(ctx);
  if (childId === parentId) throw new BadRequestError('self_dependency');

  const child = await findCatalogById(ctx.prisma, childId);
  if (!child) throw new NotFoundError(`Catalog ${childId} not found`);
  const parent = await findCatalogById(ctx.prisma, parentId);
  if (!parent) throw new NotFoundError(`Catalog ${parentId} not found`);

  // Cycle check: parent must not already depend on child (directly or transitively)
  const visited = new Set<string>();
  async function wouldCycle(startId: string): Promise<boolean> {
    if (visited.has(startId)) return false;
    visited.add(startId);
    if (startId === childId) return true;
    const node = await findCatalogById(ctx.prisma, startId);
    if (!node) return false;
    for (const dep of node.dependsOn) {
      if (await wouldCycle(dep.parent.id)) return true;
    }
    return false;
  }

  if (await wouldCycle(parentId)) {
    throw new BadRequestError('catalog_cycle_detected');
  }

  await addCatalogDependency(ctx.prisma, childId, parentId);
  ctx.logger.info({ childId, parentId }, 'catalog.addDep');
}

export async function removeDependencyService(
  ctx: RequestContext,
  childId: string,
  parentId: string,
): Promise<void> {
  await requireCatalogAdmin(ctx);
  await removeCatalogDependency(ctx.prisma, childId, parentId);
  ctx.logger.info({ childId, parentId }, 'catalog.removeDep');
}

// ─── Tree / structure ───────────────────────────────────────────────────────────

export async function reorderCatalogTreeService(
  ctx: RequestContext,
  nodes: Array<{ id: string; parentCatalogId: string | null; sortOrder: number }>,
): Promise<number> {
  await requireCatalogAdmin(ctx);

  // Mirror any parent changes into the runtime dependency DAG before applying
  // the structural reorder.
  for (const node of nodes) {
    const existing = await findCatalogById(ctx.prisma, node.id);
    if (!existing) continue;
    if (existing.parentCatalogId !== node.parentCatalogId) {
      await syncStructuralDependency(ctx, node.id, existing.parentCatalogId, node.parentCatalogId);
    }
  }

  const updated = await reorderCatalogTree(ctx.prisma, nodes);
  ctx.qc.invalidate('catalog').catch((err) => ctx.logger.warn({ err }, 'qc.invalidate failed'));
  publishCatalogChanged(ctx, { scope: 'global', reason: 'reorder' });
  ctx.logger.info({ count: updated }, 'catalog.reorderTree');
  return updated;
}

export async function getCatalogOverlapService(
  ctx: RequestContext,
  catalogId: string,
): Promise<
  Array<{ catalogId: string; code: string; name: string | null; count: number; sharedCodes: string[] }>
> {
  await requireCatalogRead(ctx);
  const catalog = await findCatalogById(ctx.prisma, catalogId);
  if (!catalog) throw new NotFoundError(`Catalog ${catalogId} not found`);
  return findCatalogOverlap(ctx.prisma, catalogId);
}

// ─── Item CRUD ────────────────────────────────────────────────────────────────

export async function listItemsService(
  ctx: RequestContext,
  catalogId: string,
  opts: { parentItemId?: string | null; activeOnly?: boolean },
): Promise<CatalogItemRow[]> {
  await requireCatalogRead(ctx);
  const catalog = await findCatalogById(ctx.prisma, catalogId);
  if (!catalog) throw new NotFoundError(`Catalog ${catalogId} not found`);
  return findItemsByCatalog(ctx.prisma, catalogId, opts);
}

export interface ItemCreateInput {
  code: string;
  label?: string;
  labelTranslations?: Record<string, string>;
  parentItemId?: string;
  sortOrder?: number;
  objectField?: unknown;
  sourceLang?: string;
}

export async function createItemService(
  ctx: RequestContext,
  catalogId: string,
  input: ItemCreateInput,
): Promise<CatalogItemRow> {
  await requireCatalogWrite(ctx);
  const catalog = await findCatalogById(ctx.prisma, catalogId);
  if (!catalog) throw new NotFoundError(`Catalog ${catalogId} not found`);
  if (await checkItemCodeExists(ctx.prisma, catalogId, input.code)) {
    throw new ConflictError('item_code_taken');
  }
  if (input.parentItemId) {
    const parent = await findItemById(ctx.prisma, input.parentItemId);
    if (!parent) throw new NotFoundError('parent_item_not_found');
  }

  const { sourceLang, ...dbInput } = input;

  if (sourceLang && dbInput.label && !dbInput.labelTranslations) {
    try {
      const targetLocales = getTargetLocales(sourceLang);
      dbInput.labelTranslations = await catalogTranslateField(ctx, {
        text: dbInput.label,
        sourceLang,
        targetLocales,
        field: 'label',
        context: `catalog:${catalog.code}`,
      });
    } catch (e) {
      ctx.logger.warn({ err: e }, 'catalog.item.create: AI label translation failed');
    }
  }

  const row = await createItem(ctx.prisma, { catalogId, ...dbInput });
  ctx.logger.info({ id: row.id, catalogId, code: row.code }, 'catalog.item.create');
  ctx.qc.invalidate('catalog').catch((err) => ctx.logger.warn({ err }, 'qc.invalidate failed'));
  publishCatalogChanged(ctx, { catalogId, code: catalog.code, scope: catalog.officeId ?? 'global', reason: 'item' });
  return row;
}

export interface ItemUpdateInput {
  code?: string;
  label?: string;
  labelTranslations?: Record<string, string>;
  parentItemId?: string | null;
  sortOrder?: number;
  active?: boolean;
  objectField?: unknown;
  sourceLang?: string;
}

export async function updateItemService(
  ctx: RequestContext,
  catalogId: string,
  itemId: string,
  input: ItemUpdateInput,
): Promise<CatalogItemRow> {
  await requireCatalogWrite(ctx);
  const item = await findItemById(ctx.prisma, itemId);
  if (!item || item.catalogId !== catalogId) throw new NotFoundError(`Item ${itemId} not found`);
  if (input.code && input.code !== item.code) {
    if (await checkItemCodeExists(ctx.prisma, catalogId, input.code, itemId)) {
      throw new ConflictError('item_code_taken');
    }
  }

  const { sourceLang, ...dbInput } = input;

  if (sourceLang && dbInput.label && !dbInput.labelTranslations) {
    try {
      const targetLocales = getTargetLocales(sourceLang);
      const catalog = await findCatalogById(ctx.prisma, catalogId);
      dbInput.labelTranslations = await catalogTranslateField(ctx, {
        text: dbInput.label,
        sourceLang,
        targetLocales,
        field: 'label',
        context: catalog ? `catalog:${catalog.code}` : undefined,
      });
    } catch (e) {
      ctx.logger.warn({ err: e }, 'catalog.item.update: AI label translation failed');
    }
  }

  const row = await updateItem(ctx.prisma, itemId, dbInput);
  ctx.logger.info({ id: itemId, catalogId, changes: Object.keys(input) }, 'catalog.item.update');
  ctx.qc.invalidate('catalog').catch((err) => ctx.logger.warn({ err }, 'qc.invalidate failed'));
  publishCatalogChanged(ctx, { catalogId, scope: 'global', reason: 'item' });
  return row;
}

export async function deleteItemService(
  ctx: RequestContext,
  catalogId: string,
  itemId: string,
): Promise<void> {
  await requireCatalogWrite(ctx);
  const item = await findItemById(ctx.prisma, itemId);
  if (!item || item.catalogId !== catalogId) throw new NotFoundError(`Item ${itemId} not found`);
  await softDeleteItem(ctx.prisma, itemId);
  ctx.qc.invalidate('catalog').catch((err) => ctx.logger.warn({ err }, 'qc.invalidate failed'));
  publishCatalogChanged(ctx, { catalogId, scope: 'global', reason: 'item' });
  ctx.logger.info({ id: itemId, catalogId }, 'catalog.item.softDelete');
}

// ─── Catalog clone ────────────────────────────────────────────────────────────

/**
 * Clone a catalog (deep copy of all non-deleted items) to a new code/name.
 * Resolves parent-item links in the clone so hierarchy is preserved.
 */
export async function cloneCatalogService(
  ctx: RequestContext,
  input: { catalogId: string; newCode: string; newName?: string },
) {
  await requireCatalogWrite(ctx);

  const source = await findCatalogById(ctx.prisma, input.catalogId);
  if (!source) throw new NotFoundError('Source catalog not found');

  if (await checkCatalogCodeExists(ctx.prisma, input.newCode)) {
    throw new ConflictError('catalog_code_taken');
  }

  const cloned = await ctx.prisma.catalog.create({
    data: {
      code: input.newCode,
      name: input.newName ?? source.name,
      nameTranslations: source.nameTranslations as never,
      description: source.description,
      descriptionTranslations: source.descriptionTranslations as never,
      officeId: source.officeId,
      updatedAt: Date.now(),
    } as never,
  });

  const sourceItems = await ctx.prisma.catalog_item.findMany({
    where: { catalogId: input.catalogId, softDelete: false },
    orderBy: [{ sortOrder: 'asc' }, { code: 'asc' }],
  });

  const oldToNewId = new Map<string, string>();
  for (const item of sourceItems) {
    const rawItem = item as unknown as {
      id: string;
      code: string;
      label: string | null;
      labelTranslations: unknown;
      sortOrder: number | null;
    };
    const newItem = await createItem(ctx.prisma, {
      catalogId: cloned.id,
      code: rawItem.code,
      label: rawItem.label ?? undefined,
      labelTranslations: rawItem.labelTranslations as Record<string, string> | undefined,
      sortOrder: rawItem.sortOrder ?? 0,
    });
    oldToNewId.set(rawItem.id, newItem.id);
  }

  // Resolve parent IDs in cloned items.
  for (const item of sourceItems) {
    if (item.parentItemId) {
      const newItemId = oldToNewId.get(item.id);
      const newParentId = oldToNewId.get(item.parentItemId);
      if (newItemId && newParentId) {
        await ctx.prisma.catalog_item.update({
          where: { id: newItemId },
          data: { parentItemId: newParentId, updatedAt: Date.now() },
        });
      }
    }
  }

  const created = await findCatalogById(ctx.prisma, cloned.id);
  ctx.logger.info({ sourceId: input.catalogId, cloneId: cloned.id, code: input.newCode }, 'catalog.clone');
  ctx.qc.invalidate('catalog').catch((err: unknown) => ctx.logger.warn({ err }, 'qc.invalidate failed'));
  publishCatalogChanged(ctx, { catalogId: cloned.id, code: input.newCode, scope: source.officeId ?? 'global', reason: 'clone' });
  return created;
}

// ─── Catalog bulk operations ──────────────────────────────────────────────────

/**
 * Perform a bulk operation on catalog items (activate, deactivate, delete,
 * translate). Returns per-item results for the caller to report back.
 */
export async function bulkCatalogItemsService(
  ctx: RequestContext,
  input: {
    action: 'activate' | 'deactivate' | 'delete' | 'translate';
    itemIds: string[];
    catalogId?: string;
    sourceLang?: string;
  },
): Promise<Array<{ id: string; ok: boolean; error?: string }>> {
  await requireCatalogWrite(ctx);

  const results: Array<{ id: string; ok: boolean; error?: string }> = [];

  if (input.action === 'activate' || input.action === 'deactivate') {
    const active = input.action === 'activate';
    for (const itemId of input.itemIds) {
      try {
        await updateItem(ctx.prisma, itemId, { active });
        results.push({ id: itemId, ok: true });
      } catch (e) {
        results.push({ id: itemId, ok: false, error: e instanceof Error ? e.message : 'error' });
      }
    }
  }

  if (input.action === 'delete') {
    for (const itemId of input.itemIds) {
      try {
        await softDeleteItem(ctx.prisma, itemId);
        results.push({ id: itemId, ok: true });
      } catch (e) {
        results.push({ id: itemId, ok: false, error: e instanceof Error ? e.message : 'error' });
      }
    }
  }

  if (input.action === 'translate') {
    const catalog = input.catalogId ? await findCatalogById(ctx.prisma, input.catalogId) : null;
    if (!catalog) throw new NotFoundError('Catalog not found');
    const sourceLang = input.sourceLang ?? 'es';

    for (const itemId of input.itemIds) {
      try {
        const item = await findItemById(ctx.prisma, itemId);
        if (!item) {
          results.push({ id: itemId, ok: false, error: 'not found' });
          continue;
        }
        const label = item.label;
        const existingTranslations = item.labelTranslations as Record<string, string> | null;

        if (label && (!existingTranslations || Object.keys(existingTranslations).length < 3)) {
          const targetLocales = ['en', 'es', 'fr', 'pt', 'de', 'it', 'ar'].filter(
            (l) => l !== sourceLang,
          );
          const translations = await catalogTranslateField(ctx, {
            text: label,
            sourceLang,
            targetLocales,
            field: 'label',
            context: `catalog:${catalog.code}`,
          });
          await updateItem(ctx.prisma, itemId, {
            labelTranslations: { ...existingTranslations, ...translations },
          });
        }
        results.push({ id: itemId, ok: true });
      } catch (e) {
        results.push({ id: itemId, ok: false, error: e instanceof Error ? e.message : 'error' });
      }
    }
  }

  ctx.qc.invalidate('catalog').catch((err: unknown) => ctx.logger.warn({ err }, 'qc.invalidate failed'));
  publishCatalogChanged(ctx, { catalogId: input.catalogId ?? null, scope: 'global', reason: 'bulk' });
  return results;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

const ALL_LOCALES = ['en', 'es', 'fr', 'pt', 'de', 'it', 'ar'] as const;

function getTargetLocales(sourceLang: string): string[] {
  return ALL_LOCALES.filter((l) => l !== sourceLang);
}
