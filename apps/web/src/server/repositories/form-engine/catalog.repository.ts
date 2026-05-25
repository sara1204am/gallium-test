/**
 * Form Engine — Catalog repository
 *
 * REQ-20: form-engine authoring catalogs now live in the unified `catalog`
 * table (scope='project'), NOT the eliminated `form_engine_catalog`. The
 * authoring-specific fields are stored on the `fe*` columns:
 *   feUid · feAliases · feEditable · feTitle · feNote · feComponentId · feOptions
 * The public DTO (`FormEngineCatalog`) and every function signature are
 * unchanged so call sites need no edits.
 *
 * Covers:
 *  - List by project / component
 *  - Create with UID mint + option UID stamping
 *  - Update with option UID stamping
 *  - Delete + unlink catalogRef from all project forms
 *  - Dedup-by-value stub / Promote-inline-lists stub (unimplemented)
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

// Project-scoped catalogs use a synthetic unique `code` derived from the
// authoring uid so they never collide with global catalog codes.
function feCode(catalogUid: string): string {
  return `fe-${catalogUid}`;
}

// epoch-ms `updatedAt` — the legacy Float convention shared with `catalog`.
const nowEpoch = (): number => Date.now();

// ─── Row → shared type ────────────────────────────────────────────────────────

type CatalogRow = Awaited<ReturnType<PrismaClient['catalog']['findFirst']>>;

export function catalogRowToDto(c: NonNullable<CatalogRow>): FormEngineCatalog {
  return {
    id: c.id,
    projectId: c.projectId ?? '',
    componentId: c.feComponentId ?? null,
    name: c.name ?? '',
    description: c.description ?? '',
    uid: c.feUid ?? null,
    options: Array.isArray(c.feOptions) ? (c.feOptions as unknown as CatalogOption[]) : [],
    aliases: Array.isArray(c.feAliases) ? (c.feAliases as string[]) : [],
    editable: c.feEditable,
    title: c.feTitle ?? null,
    note: c.feNote ?? null,
    createdAt: (c.createdAt ?? new Date()).toISOString(),
    updatedAt: new Date(c.updatedAt).toISOString(),
  };
}

// ─── Queries ──────────────────────────────────────────────────────────────────

/** List catalogs for a project, optionally filtered by component. */
export async function findCatalogsByProject(
  tx: Tx,
  projectId: string,
  componentId?: string,
): Promise<FormEngineCatalog[]> {
  const rows = await (tx as PrismaClient).catalog.findMany({
    where: {
      scope: 'project',
      projectId,
      ...(componentId ? { feComponentId: componentId } : {}),
    },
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
  const row = await (tx as PrismaClient).catalog.findFirst({
    where: { id: catalogId, scope: 'project', projectId },
  });
  return row ? catalogRowToDto(row) : null;
}

/** Find by stable 8-char hex uid. */
export async function findCatalogByUid(
  tx: Tx,
  uid: string,
): Promise<FormEngineCatalog | null> {
  const row = await (tx as PrismaClient).catalog.findFirst({
    where: { feUid: uid, scope: 'project' },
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
  const row = await (tx as PrismaClient).catalog.create({
    data: {
      id,
      code: feCode(catalogUid),
      scope: 'project',
      projectId: data.projectId,
      name: data.name,
      description: data.description ?? '',
      feOptions: options as Prisma.InputJsonValue,
      feComponentId: data.componentId ?? null,
      feAliases: (data.aliases ?? []) as Prisma.InputJsonValue,
      feUid: catalogUid,
      feEditable: true,
      feTitle: cleanCatalogText(data.title),
      feNote: cleanCatalogText(data.note),
      updatedAt: nowEpoch(),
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
  const update: Record<string, unknown> = { updatedAt: nowEpoch() };

  if (data.name != null) update.name = data.name;
  if (data.description != null) update.description = data.description;
  if (data.editable !== undefined) update.feEditable = !!data.editable;
  if (Array.isArray(data.aliases)) update.feAliases = data.aliases;
  if ('title' in data) update.feTitle = cleanCatalogText(data.title);
  if ('note' in data) update.feNote = cleanCatalogText(data.note);

  if (Array.isArray(data.options)) {
    const used = await collectUsedUids(tx);
    const opts = [...data.options];
    ensureCatalogOptionUids(opts, used);
    update.feOptions = opts;
  }

  const row = await (tx as PrismaClient).catalog.update({
    where: { id },
    data: update as Prisma.catalogUpdateInput,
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
  await (tx as PrismaClient).catalog.deleteMany({
    where: { id: catalogId, scope: 'project', projectId },
  });
}

// ─── Dedup + promote helpers (intentional no-op stubs) ───────────────────────
//
// These two are stubs for a POSSIBLE future catalog-maintenance feature.
// They are deliberately verified no-ops; their routes return
// `{ notImplemented: true, ... }`. Implementing either is net-new feature work
// that needs a spec first.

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
