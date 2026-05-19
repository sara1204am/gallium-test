/**
 * Form Engine — FormVersion repository
 *
 * Manages `form_engine_form_version`: append-only snapshot history per
 * workbench form. Implements:
 *  - List versions (newest first) with lightweight metadata + fieldCount
 *  - Fetch a single version's full payload (fields + choiceLists)
 *  - Snapshot: create a new version from the form's current state, compute
 *    a shallow change-summary versus the previous version
 *  - Restore: overwrite the live form with a historical snapshot and append
 *    a new version row (history is always append-only)
 *
 * Query logic ported from:
 *   casper-zn45/backend/src/routes/form-engine-author/index.ts
 *   (GET/POST /form-versions/:formId, GET /form-versions/:formId/:v,
 *    POST /form-versions/:formId/:v/restore)
 *   casper-zn45/backend/src/routes/form-engine-author/lib.ts
 *   (diffFieldVersions → exported here as diffFields)
 */

import type { PrismaClient, Prisma } from '@prisma/client';
import type { FormEngineFormVersion, FieldElement } from '@ga10/shared';

type Tx = PrismaClient | Parameters<Parameters<PrismaClient['$transaction']>[0]>[0];

// ─── Field diff (port of lib.ts:diffFieldVersions) ───────────────────────────

export interface FieldDiffSummary {
  added: string[];
  removed: string[];
  renamed: Array<{ from: string; to: string }>;
  modified: string[];
}

const WATCHED_PROPS = [
  'label',
  'type',
  'required',
  'choiceList',
  'catalogRef',
  'commonFieldRef',
  'hint',
] as const;

function keyOf(f: Record<string, unknown>): string {
  const uid = f.uid;
  return typeof uid === 'string' ? uid : `name:${String(f.name ?? '')}`;
}

/**
 * Shallow change summary between two field arrays. Matches by uid first,
 * falls back to name-keyed pseudo-key. Used by the snapshot endpoint.
 */
export function diffFields(
  oldFields: unknown,
  newFields: unknown,
): FieldDiffSummary {
  const oldArr = Array.isArray(oldFields)
    ? (oldFields as Array<Record<string, unknown>>)
    : [];
  const newArr = Array.isArray(newFields)
    ? (newFields as Array<Record<string, unknown>>)
    : [];

  const oldByKey = new Map<string, Record<string, unknown>>();
  const newByKey = new Map<string, Record<string, unknown>>();
  for (const f of oldArr) {
    if (f && typeof f === 'object') oldByKey.set(keyOf(f), f);
  }
  for (const f of newArr) {
    if (f && typeof f === 'object') newByKey.set(keyOf(f), f);
  }

  const added: string[] = [];
  const removed: string[] = [];
  const renamed: Array<{ from: string; to: string }> = [];
  const modified: string[] = [];

  for (const [k, nf] of newByKey.entries()) {
    const of = oldByKey.get(k);
    if (!of) {
      added.push(String(nf.name ?? '?'));
      continue;
    }
    const on = String(of.name ?? '');
    const nn = String(nf.name ?? '');
    if (on !== nn) renamed.push({ from: on, to: nn });
    const changed = WATCHED_PROPS.some(
      (p) => JSON.stringify(of[p]) !== JSON.stringify(nf[p]),
    );
    if (changed) modified.push(nn);
  }
  for (const [k, of] of oldByKey.entries()) {
    if (!newByKey.has(k)) removed.push(String(of.name ?? '?'));
  }

  return { added, removed, renamed, modified };
}

// ─── Row → shared type ────────────────────────────────────────────────────────

type VersionRow = Awaited<
  ReturnType<PrismaClient['form_engine_form_version']['findFirst']>
>;

export function versionRowToDto(r: NonNullable<VersionRow>): FormEngineFormVersion {
  return {
    id: r.id,
    formId: r.formId,
    version: r.version,
    fields: Array.isArray(r.fields) ? (r.fields as unknown as FieldElement[]) : [],
    choiceLists: r.choiceLists
      ? (r.choiceLists as unknown as FormEngineFormVersion['choiceLists'])
      : {},
    changeSummary: r.changeSummary
      ? (r.changeSummary as Record<string, unknown>)
      : null,
    notes: r.notes,
    savedAt: r.savedAt.toISOString(),
  };
}

// ─── Version list metadata (without full payload) ─────────────────────────────

export interface FormVersionMeta {
  version: number;
  savedAt: string;
  notes: string;
  fieldCount: number;
  changeSummary: Record<string, unknown> | null;
}

// ─── Queries ──────────────────────────────────────────────────────────────────

/** List version metadata for a form, newest first. */
export async function listVersions(
  tx: Tx,
  formId: string,
): Promise<FormVersionMeta[]> {
  const rows = await (tx as PrismaClient).form_engine_form_version.findMany({
    where: { formId },
    orderBy: { version: 'desc' },
  });
  return rows.map((r) => ({
    version: r.version,
    savedAt: r.savedAt.toISOString(),
    notes: r.notes,
    fieldCount: Array.isArray(r.fields) ? (r.fields as unknown[]).length : 0,
    changeSummary: r.changeSummary ? (r.changeSummary as Record<string, unknown>) : null,
  }));
}

/** Fetch a single version's full payload. */
export async function findVersion(
  tx: Tx,
  formId: string,
  version: number,
): Promise<FormEngineFormVersion | null> {
  const row = await (tx as PrismaClient).form_engine_form_version.findUnique({
    where: { formId_version: { formId, version } },
  });
  return row ? versionRowToDto(row) : null;
}

/**
 * Snapshot the form's current fields + choiceLists as a new immutable version.
 * Increments `currentVersion` on the parent form row. Computes a shallow
 * change-summary versus the previous snapshot (if any).
 *
 * Returns `{ version: number }`.
 */
export async function snapshotForm(
  tx: Tx,
  formId: string,
  notes: string,
): Promise<{ version: number }> {
  const f = await (tx as PrismaClient).form_engine_workbench_form.findUnique({
    where: { id: formId },
    select: { fields: true, choiceLists: true, currentVersion: true },
  });
  if (!f) throw new Error(`WorkbenchForm not found: ${formId}`);

  const newVer = (f.currentVersion ?? 0) + 1;

  let changeSummary: FieldDiffSummary | null = null;
  if (f.currentVersion && f.currentVersion > 0) {
    const prev = await (tx as PrismaClient).form_engine_form_version.findUnique({
      where: { formId_version: { formId, version: f.currentVersion } },
      select: { fields: true },
    });
    if (prev) changeSummary = diffFields(prev.fields, f.fields);
  }

  await (tx as PrismaClient).form_engine_form_version.create({
    data: {
      formId,
      version: newVer,
      fields: (f.fields ?? []) as Prisma.InputJsonValue,
      choiceLists: (f.choiceLists ?? {}) as Prisma.InputJsonValue,
      notes,
      changeSummary: changeSummary ? (changeSummary as unknown as Prisma.InputJsonValue) : undefined,
    },
  });

  await (tx as PrismaClient).form_engine_workbench_form.update({
    where: { id: formId },
    data: { currentVersion: newVer },
  });

  return { version: newVer };
}

/**
 * Restore a historical version as the new current state. The form's
 * fields + choiceLists are overwritten. A new version row is appended
 * (history is always append-only).
 *
 * Returns `{ version: number, restoredFrom: number }`.
 */
export async function restoreVersion(
  tx: Tx,
  formId: string,
  version: number,
): Promise<{ version: number; restoredFrom: number }> {
  const old = await (tx as PrismaClient).form_engine_form_version.findUnique({
    where: { formId_version: { formId, version } },
    select: { fields: true, choiceLists: true },
  });
  if (!old) throw new Error(`Version ${version} not found for form ${formId}`);

  const f = await (tx as PrismaClient).form_engine_workbench_form.findUnique({
    where: { id: formId },
    select: { currentVersion: true },
  });
  if (!f) throw new Error(`WorkbenchForm not found: ${formId}`);

  const newVer = (f.currentVersion ?? 0) + 1;

  await (tx as PrismaClient).form_engine_workbench_form.update({
    where: { id: formId },
    data: {
      fields: (old.fields ?? []) as Prisma.InputJsonValue,
      choiceLists: (old.choiceLists ?? {}) as Prisma.InputJsonValue,
      currentVersion: newVer,
      updatedAt: new Date(),
    },
  });

  await (tx as PrismaClient).form_engine_form_version.create({
    data: {
      formId,
      version: newVer,
      fields: (old.fields ?? []) as Prisma.InputJsonValue,
      choiceLists: (old.choiceLists ?? {}) as Prisma.InputJsonValue,
      notes: `Restored from v${version}`,
    },
  });

  return { version: newVer, restoredFrom: version };
}
