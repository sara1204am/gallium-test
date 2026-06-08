/**
 * Form Engine — FormVersion repository
 *
 * Manages `fe_form_version`: append-only snapshot history per workbench form.
 * List, fetch, snapshot (with shallow change-summary), restore.
 *
 * Restored + adapted from master. Schema-shape changes vs master:
 *   - model `form_engine_form_version` → `fe_form_version`;
 *   - the field list column is `schema` (master used `fields`); the version row
 *     also pins `columns`;
 *   - the timestamp column is `createdAt` (master used `savedAt`); a `label`
 *     and `createdBy` column were added;
 *   - the parent form's field list is `fe_workbench_form.schema`.
 */

import type {
  ChoiceList,
  ColumnDef,
  FieldElement,
  FormEngineFormVersion,
} from '@ga10/shared';
import type { Prisma, PrismaClient } from '@prisma/client';

type Tx = PrismaClient | Prisma.TransactionClient;

const nowEpoch = (): number => Date.now();

// ─── Field diff (port of master lib.ts:diffFieldVersions) ────────────────────

export interface FieldDiffSummary {
  added: string[];
  removed: string[];
  renamed: Array<{ from: string; to: string }>;
  modified: string[];
}

const WATCHED_PROPS = [
  'label',
  'type',
  'validators',
  'options',
  'catalogCode',
  'commonFieldRef',
  'text',
] as const;

function keyOf(f: Record<string, unknown>): string {
  const uid = f.uid;
  return typeof uid === 'string' ? uid : `key:${String(f.key ?? '')}`;
}

/**
 * Shallow change summary between two field arrays. Matches by uid first, falls
 * back to a key-keyed pseudo-key. Used by the snapshot path.
 */
export function diffFields(oldFields: unknown, newFields: unknown): FieldDiffSummary {
  const oldArr = Array.isArray(oldFields)
    ? (oldFields as Array<Record<string, unknown>>)
    : [];
  const newArr = Array.isArray(newFields)
    ? (newFields as Array<Record<string, unknown>>)
    : [];

  const oldByKey = new Map<string, Record<string, unknown>>();
  const newByKey = new Map<string, Record<string, unknown>>();
  for (const f of oldArr) {
    if (f && typeof f === 'object' && f.type !== 'title') oldByKey.set(keyOf(f), f);
  }
  for (const f of newArr) {
    if (f && typeof f === 'object' && f.type !== 'title') newByKey.set(keyOf(f), f);
  }

  const added: string[] = [];
  const removed: string[] = [];
  const renamed: Array<{ from: string; to: string }> = [];
  const modified: string[] = [];

  for (const [k, nf] of newByKey.entries()) {
    const of = oldByKey.get(k);
    if (!of) {
      added.push(String(nf.key ?? '?'));
      continue;
    }
    const on = String(of.key ?? '');
    const nn = String(nf.key ?? '');
    if (on !== nn) renamed.push({ from: on, to: nn });
    const changed = WATCHED_PROPS.some(
      (p) => JSON.stringify(of[p]) !== JSON.stringify(nf[p]),
    );
    if (changed) modified.push(nn);
  }
  for (const [k, of] of oldByKey.entries()) {
    if (!newByKey.has(k)) removed.push(String(of.key ?? '?'));
  }

  return { added, removed, renamed, modified };
}

// ─── Row → shared type ────────────────────────────────────────────────────────

type VersionRow = NonNullable<
  Awaited<ReturnType<PrismaClient['fe_form_version']['findFirst']>>
>;

export function versionRowToDto(r: VersionRow): FormEngineFormVersion {
  return {
    id: r.id,
    formId: r.formId,
    version: r.version,
    schema: Array.isArray(r.schema) ? (r.schema as unknown as FieldElement[]) : [],
    columns: Array.isArray(r.columns) ? (r.columns as unknown as ColumnDef[]) : [],
    choiceLists: (r.choiceLists as unknown as Record<string, ChoiceList>) ?? {},
    label: r.label ?? null,
    notes: r.notes,
    changeSummary: (r.changeSummary as Record<string, unknown> | null) ?? null,
    createdAt: r.createdAt.toISOString(),
    createdBy: r.createdBy ?? null,
  };
}

// ─── Version list metadata (without full payload) ─────────────────────────────

export interface FormVersionMeta {
  version: number;
  createdAt: string;
  notes: string;
  label: string | null;
  fieldCount: number;
  changeSummary: Record<string, unknown> | null;
}

// ─── Queries ──────────────────────────────────────────────────────────────────

/** List version metadata for a form, newest first. */
export async function listVersions(
  tx: Tx,
  formId: string,
): Promise<FormVersionMeta[]> {
  const rows = await (tx as PrismaClient).fe_form_version.findMany({
    where: { formId },
    orderBy: { version: 'desc' },
  });
  return rows.map((r) => ({
    version: r.version,
    createdAt: r.createdAt.toISOString(),
    notes: r.notes,
    label: r.label ?? null,
    fieldCount: Array.isArray(r.schema) ? (r.schema as unknown[]).length : 0,
    changeSummary: (r.changeSummary as Record<string, unknown> | null) ?? null,
  }));
}

/** Fetch a single version's full payload. */
export async function findVersion(
  tx: Tx,
  formId: string,
  version: number,
): Promise<FormEngineFormVersion | null> {
  const row = await (tx as PrismaClient).fe_form_version.findUnique({
    where: { formId_version: { formId, version } },
  });
  return row ? versionRowToDto(row) : null;
}

/**
 * Snapshot the form's current schema + columns + choiceLists as a new immutable
 * version. Increments `currentVersion` on the parent form. Computes a shallow
 * change-summary versus the previous snapshot (if any). Returns `{ version }`.
 */
export async function snapshotForm(
  tx: Tx,
  formId: string,
  opts: { notes?: string; label?: string | null; createdBy?: string | null } = {},
): Promise<{ version: number }> {
  const client = tx as PrismaClient;
  const f = await client.fe_workbench_form.findUnique({
    where: { id: formId },
    select: { schema: true, columns: true, choiceLists: true, currentVersion: true },
  });
  if (!f) throw new Error(`WorkbenchForm not found: ${formId}`);

  const newVer = (f.currentVersion ?? 0) + 1;

  let changeSummary: FieldDiffSummary | null = null;
  if (f.currentVersion && f.currentVersion > 0) {
    const prev = await client.fe_form_version.findUnique({
      where: { formId_version: { formId, version: f.currentVersion } },
      select: { schema: true },
    });
    if (prev) changeSummary = diffFields(prev.schema, f.schema);
  }

  await client.fe_form_version.create({
    data: {
      formId,
      version: newVer,
      schema: (f.schema ?? []) as Prisma.InputJsonValue,
      columns: (f.columns ?? []) as Prisma.InputJsonValue,
      choiceLists: (f.choiceLists ?? {}) as Prisma.InputJsonValue,
      notes: opts.notes ?? '',
      label: opts.label ?? null,
      createdBy: opts.createdBy ?? null,
      changeSummary: changeSummary
        ? (changeSummary as unknown as Prisma.InputJsonValue)
        : undefined,
    },
  });

  await client.fe_workbench_form.update({
    where: { id: formId },
    data: { currentVersion: newVer, updatedAt: nowEpoch() },
  });

  return { version: newVer };
}

/**
 * Restore a historical version as the new current state. The form's schema +
 * columns + choiceLists are overwritten. A new version row is appended (history
 * is always append-only). Returns `{ version, restoredFrom }`.
 */
export async function restoreVersion(
  tx: Tx,
  formId: string,
  version: number,
  createdBy?: string | null,
): Promise<{ version: number; restoredFrom: number }> {
  const client = tx as PrismaClient;
  const old = await client.fe_form_version.findUnique({
    where: { formId_version: { formId, version } },
    select: { schema: true, columns: true, choiceLists: true },
  });
  if (!old) throw new Error(`Version ${version} not found for form ${formId}`);

  const f = await client.fe_workbench_form.findUnique({
    where: { id: formId },
    select: { currentVersion: true },
  });
  if (!f) throw new Error(`WorkbenchForm not found: ${formId}`);

  const newVer = (f.currentVersion ?? 0) + 1;
  const schema = (old.schema ?? []) as Prisma.InputJsonValue;
  const columns = (old.columns ?? []) as Prisma.InputJsonValue;
  const choiceLists = (old.choiceLists ?? {}) as Prisma.InputJsonValue;

  await client.fe_workbench_form.update({
    where: { id: formId },
    data: {
      schema,
      columns,
      choiceLists,
      currentVersion: newVer,
      updatedAt: nowEpoch(),
    },
  });

  await client.fe_form_version.create({
    data: {
      formId,
      version: newVer,
      schema,
      columns,
      choiceLists,
      notes: `Restored from v${version}`,
      label: null,
      createdBy: createdBy ?? null,
    },
  });

  return { version: newVer, restoredFrom: version };
}
