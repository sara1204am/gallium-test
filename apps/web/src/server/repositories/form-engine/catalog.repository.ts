/**
 * Form Engine — Catalog repository
 *
 * Form-engine authoring catalogs live in the unified `catalog` table
 * (scope='project'), NOT a separate `fe_catalog` model. The authoring-specific
 * fields are stored on the `fe*` columns:
 *   feUid · feAliases · feEditable · feTitle · feNote · feComponentId · feOptions
 *
 * Restored + adapted from master. Notable changes:
 *   - the DTO shape (`FormEngineCatalog`) + `CatalogOption` are defined locally
 *     here — the new Phase 2a `@ga10/shared` form-engine contract exposes only
 *     the PACKAGE catalog types (`PackageCatalog`), not an authoring catalog
 *     DTO. The package builder consumes this DTO and lowers it to
 *     `PackageCatalog`;
 *   - delete unlinks `catalogCode`/`catalogRef` from project forms' `schema`
 *     (master scanned `fields`).
 */

import type { Prisma, PrismaClient } from '@prisma/client';
import {
  collectUsedUids,
  ensureCatalogOptionUids,
  mintUniqueUid,
  nextRowId,
} from './uid';

type Tx = PrismaClient | Prisma.TransactionClient;

const nowEpoch = (): number => Date.now();

// ─── Authoring catalog DTO (local — no @ga10/shared equivalent yet) ──────────

/** A single authoring choice option carried on `catalog.feOptions`. */
export interface CatalogOption {
  value: string;
  /** Per-language label map, e.g. `{ en: "Foo", fr: "..." }`. */
  label: Record<string, string> | string;
  uid?: string;
  [extra: string]: unknown;
}

/**
 * An authoring catalog (project-scoped `catalog` row). The DTO the workbench +
 * package builder code against.
 */
export interface FormEngineCatalog {
  id: string;
  projectId: string;
  componentId: string | null;
  name: string;
  description: string;
  uid: string | null;
  options: CatalogOption[];
  aliases: string[];
  editable: boolean;
  title: string | null;
  note: string | null;
  createdAt: string;
  updatedAt: number;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────

/** Trim, empty-string → null. */
function cleanCatalogText(value: unknown): string | null {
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

// ─── Row → shared type ────────────────────────────────────────────────────────

type CatalogRow = NonNullable<
  Awaited<ReturnType<PrismaClient['catalog']['findFirst']>>
>;

export function catalogRowToDto(c: CatalogRow): FormEngineCatalog {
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
    updatedAt: c.updatedAt,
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
      softDelete: false,
      ...(componentId ? { feComponentId: componentId } : {}),
    },
    orderBy: { createdAt: 'asc' },
  });
  return rows.map(catalogRowToDto);
}

/** List all catalogs for a project (no component filter). */
export async function findAllCatalogsByProject(
  tx: Tx,
  projectId: string,
): Promise<FormEngineCatalog[]> {
  return findCatalogsByProject(tx, projectId);
}

/** Find a single catalog by id + project scope. */
export async function findCatalogById(
  tx: Tx,
  projectId: string,
  catalogId: string,
): Promise<FormEngineCatalog | null> {
  const row = await (tx as PrismaClient).catalog.findFirst({
    where: { id: catalogId, scope: 'project', projectId, softDelete: false },
  });
  return row ? catalogRowToDto(row) : null;
}

/** Find by stable 8-char hex uid. */
export async function findCatalogByUid(
  tx: Tx,
  uid: string,
): Promise<FormEngineCatalog | null> {
  const row = await (tx as PrismaClient).catalog.findFirst({
    where: { feUid: uid, scope: 'project', softDelete: false },
  });
  return row ? catalogRowToDto(row) : null;
}

/**
 * Create a catalog. Mints a UID for the catalog itself and stamps missing UIDs
 * on every option in the supplied list.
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
 * Update a catalog. Keys absent from `data` are left untouched. Stamps option
 * UIDs when `options` is supplied. `title`/`note` use the present-in-object
 * pattern (explicit null clears).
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
 * Soft-delete a catalog AND unlink `catalogCode`/`catalogRef` from every form
 * field (in the project's `schema`) that referenced it. The inline
 * `choiceLists` entry remains as a runtime fallback.
 */
export async function deleteCatalog(
  tx: Tx,
  projectId: string,
  catalogId: string,
): Promise<void> {
  const client = tx as PrismaClient;
  const target = await client.catalog.findFirst({
    where: { id: catalogId, scope: 'project', projectId },
    select: { code: true },
  });
  const refs = new Set<string>([catalogId]);
  if (target?.code) refs.add(target.code);

  const siblings = await client.fe_workbench_form.findMany({
    where: { projectId, softDelete: false },
    select: { id: true, schema: true },
  });
  for (const sib of siblings) {
    if (!Array.isArray(sib.schema)) continue;
    const arr = sib.schema as Array<Record<string, unknown>>;
    let changed = false;
    for (const f of arr) {
      if (!f || typeof f !== 'object') continue;
      if (typeof f.catalogRef === 'string' && refs.has(f.catalogRef)) {
        delete f.catalogRef;
        changed = true;
      }
      if (typeof f.catalogCode === 'string' && refs.has(f.catalogCode)) {
        delete f.catalogCode;
        changed = true;
      }
    }
    if (changed) {
      await client.fe_workbench_form.update({
        where: { id: sib.id },
        data: { schema: arr as Prisma.InputJsonValue, updatedAt: nowEpoch() },
      });
    }
  }
  await client.catalog.updateMany({
    where: { id: catalogId, scope: 'project', projectId },
    data: { softDelete: true, updatedAt: nowEpoch() },
  });
}

// ─── Dedup + promote helpers (intentional no-op stubs) ───────────────────────
//
// Stubs for a POSSIBLE future catalog-maintenance feature. Deliberate no-ops;
// implementing either is net-new feature work that needs a spec first.

/**
 * Deduplicate catalogs that share option values across a project.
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
