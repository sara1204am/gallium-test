/**
 * Form Engine — Catalog repository
 *
 * Covers `form_engine_catalog` CRUD:
 *  - List by project / component
 *  - Create with UID mint + option UID stamping
 *  - Update with option UID stamping
 *  - Delete + unlink catalogRef from all project forms
 *  - Dedup-by-value stub (unimplemented future feature — see below)
 *  - Promote-inline-lists stub (same status)
 *
 * Query logic ported from:
 *   casper-zn45/backend/src/routes/form-engine-author/index.ts
 *   (GET/POST/PUT/DELETE /catalogs, catalogToWire, cleanCatalogText)
 */

import type { PrismaClient, Prisma } from '@prisma/client';
import type { FormEngineCatalog, CatalogOption } from '@ga10/shared';
import {
  nextRowId,
  collectUsedUids,
  mintUniqueUid,
  ensureCatalogOptionUids,
} from './uid';

type Tx = PrismaClient | Parameters<Parameters<PrismaClient['$transaction']>[0]>[0];

// ─── Helper: normalize text fields ────────────────────────────────────────────
// Port of Casper's `_clean_catalog_text`: trim, empty-string → null.

function cleanCatalogText(value: unknown): string | null {
  if (value == null) return null;
  if (typeof value === 'string') {
    const stripped = value.trim();
    return stripped || null;
  }
  return null;
}

// ─── Row → shared type ────────────────────────────────────────────────────────

type CatalogRow = Awaited<
  ReturnType<PrismaClient['form_engine_catalog']['findFirst']>
>;

export function catalogRowToDto(c: NonNullable<CatalogRow>): FormEngineCatalog {
  return {
    id: c.id,
    projectId: c.projectId,
    componentId: c.componentId ?? null,
    name: c.name,
    description: c.description,
    uid: c.uid ?? null,
    options: Array.isArray(c.options) ? (c.options as unknown as CatalogOption[]) : [],
    aliases: Array.isArray(c.aliases) ? (c.aliases as string[]) : [],
    editable: c.editable,
    title: c.title ?? null,
    note: c.note ?? null,
    createdAt: c.createdAt.toISOString(),
    updatedAt: c.updatedAt.toISOString(),
  };
}

// ─── Queries ──────────────────────────────────────────────────────────────────

/** List catalogs for a project, optionally filtered by component. */
export async function findCatalogsByProject(
  tx: Tx,
  projectId: string,
  componentId?: string,
): Promise<FormEngineCatalog[]> {
  const rows = await (tx as PrismaClient).form_engine_catalog.findMany({
    where: { projectId, ...(componentId ? { componentId } : {}) },
    orderBy: { createdAt: 'asc' },
  });
  return rows.map(catalogRowToDto);
}

/** Find a single catalog by id + project scope. */
export async function findCatalogById(
  tx: Tx,
  projectId: string,
  catalogId: string,
): Promise<FormEngineCatalog | null> {
  const row = await (tx as PrismaClient).form_engine_catalog.findFirst({
    where: { id: catalogId, projectId },
  });
  return row ? catalogRowToDto(row) : null;
}

/** Find by stable 8-char hex uid. */
export async function findCatalogByUid(
  tx: Tx,
  uid: string,
): Promise<FormEngineCatalog | null> {
  const row = await (tx as PrismaClient).form_engine_catalog.findFirst({
    where: { uid },
  });
  return row ? catalogRowToDto(row) : null;
}

/** List all catalogs for a project (used by package builder — no component filter). */
export async function findAllCatalogsByProject(
  tx: Tx,
  projectId: string,
): Promise<FormEngineCatalog[]> {
  return findCatalogsByProject(tx, projectId);
}

/**
 * Create a catalog. Mints a UID for the catalog itself and stamps
 * missing UIDs on every option in the supplied list.
 */
export async function createCatalog(
  tx: Tx,
  data: {
    projectId: string;
    name: string;
    description?: string;
    options?: unknown[];
    componentId?: string | null;
    aliases?: string[];
    title?: string | null;
    note?: string | null;
  },
): Promise<FormEngineCatalog> {
  const used = await collectUsedUids(tx);
  const catalogUid = mintUniqueUid(used);
  if (!catalogUid) throw new Error('Could not generate a unique catalog UID');

  const options = Array.isArray(data.options) ? [...data.options] : [];
  ensureCatalogOptionUids(options, used);

  const id = nextRowId('cat');
  const row = await (tx as PrismaClient).form_engine_catalog.create({
    data: {
      id,
      projectId: data.projectId,
      name: data.name,
      description: data.description ?? '',
      options: options as Prisma.InputJsonValue,
      componentId: data.componentId ?? null,
      aliases: (data.aliases ?? []) as Prisma.InputJsonValue,
      uid: catalogUid,
      title: cleanCatalogText(data.title),
      note: cleanCatalogText(data.note),
    },
  });
  return catalogRowToDto(row);
}

/**
 * Update a catalog. Keys absent from `data` are left untouched.
 * Stamps option UIDs when `options` is supplied.
 * `title` and `note` use the present-in-object pattern (explicit null clears).
 */
export async function updateCatalog(
  tx: Tx,
  id: string,
  data: Partial<{
    name: string | null;
    description: string | null;
    options: unknown[];
    aliases: string[];
    editable: boolean;
    title: string | null;
    note: string | null;
  }>,
): Promise<FormEngineCatalog> {
  const update: Record<string, unknown> = { updatedAt: new Date() };

  if (data.name != null) update.name = data.name;
  if (data.description != null) update.description = data.description;
  if (data.editable !== undefined) update.editable = !!data.editable;
  if (Array.isArray(data.aliases)) update.aliases = data.aliases;
  if ('title' in data) update.title = cleanCatalogText(data.title);
  if ('note' in data) update.note = cleanCatalogText(data.note);

  if (Array.isArray(data.options)) {
    const used = await collectUsedUids(tx);
    const opts = [...data.options];
    ensureCatalogOptionUids(opts, used);
    update.options = opts;
  }

  const row = await (tx as PrismaClient).form_engine_catalog.update({
    where: { id },
    data: update as Prisma.form_engine_catalogUpdateInput,
  });
  return catalogRowToDto(row);
}

/**
 * Delete a catalog AND unlink `catalogRef` from every form field that
 * referenced it in the same project. The inline `choiceLists` entry
 * remains as a runtime fallback (Casper "Q5.2 Option B" decision).
 */
export async function deleteCatalog(
  tx: Tx,
  projectId: string,
  catalogId: string,
): Promise<void> {
  // Scan project forms and strip catalogRef === catalogId
  const siblings = await (tx as PrismaClient).form_engine_workbench_form.findMany({
    where: { projectId },
    select: { id: true, fields: true },
  });
  for (const sib of siblings) {
    if (!Array.isArray(sib.fields)) continue;
    const arr = sib.fields as Array<Record<string, unknown>>;
    let changed = false;
    for (const f of arr) {
      if (f && typeof f === 'object' && f.catalogRef === catalogId) {
        delete f.catalogRef;
        changed = true;
      }
    }
    if (changed) {
      await (tx as PrismaClient).form_engine_workbench_form.update({
        where: { id: sib.id },
        data: { fields: arr as Prisma.InputJsonValue, updatedAt: new Date() },
      });
    }
  }
  await (tx as PrismaClient).form_engine_catalog.deleteMany({
    where: { id: catalogId, projectId },
  });
}

// ─── Dedup + promote helpers (intentional no-op stubs) ───────────────────────
//
// These two are stubs for a POSSIBLE future catalog-maintenance feature.
// The functionality did NOT exist in the legacy platform — there is nothing
// to "port" — and it has not been specified. They are deliberately verified
// no-ops; their routes return `{ notImplemented: true, ... }`. Implementing
// either is net-new feature work that needs a spec first (what counts as a
// duplicate; how form references are re-pointed when catalogs are merged).

/**
 * Deduplicate catalogs that share the same option values across a project.
 * Intentional no-op stub — unimplemented, unspecified future feature.
 */
export async function dedupCatalogsByValue(
  _tx: Tx,
  _projectId: string,
): Promise<{ merged: number; removed: number }> {
  return { merged: 0, removed: 0 };
}

/**
 * Promote inline `choiceLists` entries to shared catalogs.
 * Intentional no-op stub — unimplemented, unspecified future feature.
 */
export async function promoteInlineLists(
  _tx: Tx,
  _projectId: string,
): Promise<{ promoted: number }> {
  return { promoted: 0 };
}
