/**
 * Form Engine — UndoLog repository
 *
 * Manages `fe_undo_log`: per-field operation history for Cmd+Z / Cmd+Y in the
 * form editor. Append, query status, undo (apply `beforeState`), redo (reapply
 * `afterState`).
 *
 * Restored + adapted from master:
 *   - model `form_engine_form_undo_log` → `fe_undo_log`;
 *   - undo/redo apply onto `fe_workbench_form.schema` (master used `fields`),
 *     matching the affected leaf by its stable `uid`;
 *   - `updatedAt` is `Float` epoch-ms on the parent form.
 */

import { Prisma } from '@prisma/client';
import type { PrismaClient } from '@prisma/client';
import type { FormEngineFormUndoLogEntry } from '@ga10/shared';

type Tx = PrismaClient | Prisma.TransactionClient;

const nowEpoch = (): number => Date.now();

// ─── Row → shared type ────────────────────────────────────────────────────────

type UndoLogRow = NonNullable<
  Awaited<ReturnType<PrismaClient['fe_undo_log']['findFirst']>>
>;

export function undoLogRowToDto(r: UndoLogRow): FormEngineFormUndoLogEntry {
  return {
    id: r.id,
    formId: r.formId,
    userId: r.userId ?? null,
    userName: r.userName ?? null,
    opType: r.opType,
    fieldUid: r.fieldUid ?? null,
    beforeState: (r.beforeState as Record<string, unknown> | null) ?? null,
    afterState: (r.afterState as Record<string, unknown> | null) ?? null,
    description: r.description,
    isUndone: r.isUndone,
    createdAt: r.createdAt.toISOString(),
  };
}

// ─── Undo status ──────────────────────────────────────────────────────────────

export interface UndoStatus {
  canUndo: boolean;
  canRedo: boolean;
  lastDescription: string;
  nextUndoDescription: string;
  nextRedoDescription: string;
}

/** Return undo / redo status for the editor toolbar. */
export async function getUndoStatus(
  tx: Tx,
  formId: string,
  userId: string,
): Promise<UndoStatus> {
  const client = tx as PrismaClient;
  const [nextUndo, nextRedo] = await Promise.all([
    client.fe_undo_log.findFirst({
      where: { formId, userId, isUndone: false },
      orderBy: { createdAt: 'desc' },
      select: { description: true },
    }),
    client.fe_undo_log.findFirst({
      where: { formId, userId, isUndone: true },
      orderBy: { createdAt: 'desc' },
      select: { description: true },
    }),
  ]);

  return {
    canUndo: nextUndo !== null,
    canRedo: nextRedo !== null,
    lastDescription: nextUndo?.description ?? '',
    nextUndoDescription: nextUndo?.description ?? '',
    nextRedoDescription: nextRedo?.description ?? '',
  };
}

// ─── Append ───────────────────────────────────────────────────────────────────

/** Append a single operation to the undo log. */
export async function appendUndoEntry(
  tx: Tx,
  data: {
    formId: string;
    userId?: string | null;
    userName?: string | null;
    opType: string;
    fieldUid?: string | null;
    beforeState?: Record<string, unknown> | null;
    afterState?: Record<string, unknown> | null;
    description?: string;
  },
): Promise<FormEngineFormUndoLogEntry> {
  const row = await (tx as PrismaClient).fe_undo_log.create({
    data: {
      formId: data.formId,
      userId: data.userId ?? null,
      userName: data.userName ?? null,
      opType: data.opType,
      fieldUid: data.fieldUid ?? null,
      beforeState:
        data.beforeState != null
          ? (data.beforeState as Prisma.InputJsonValue)
          : Prisma.DbNull,
      afterState:
        data.afterState != null
          ? (data.afterState as Prisma.InputJsonValue)
          : Prisma.DbNull,
      description: data.description ?? '',
      isUndone: false,
    },
  });
  return undoLogRowToDto(row);
}

// ─── Undo / Redo ──────────────────────────────────────────────────────────────

/** Apply a recorded state onto the live form's `schema` leaf matched by uid. */
async function applyStateToField(
  client: PrismaClient,
  formId: string,
  fieldUid: string,
  state: Record<string, unknown>,
): Promise<void> {
  const form = await client.fe_workbench_form.findUnique({
    where: { id: formId },
    select: { schema: true },
  });
  if (!form) return;
  const fields = Array.isArray(form.schema)
    ? (form.schema as Array<Record<string, unknown>>)
    : [];
  let changed = false;
  for (const f of fields) {
    if (f && typeof f === 'object' && f.uid === fieldUid) {
      Object.assign(f, state);
      changed = true;
      break;
    }
  }
  if (changed) {
    await client.fe_workbench_form.update({
      where: { id: formId },
      data: { schema: fields as Prisma.InputJsonValue, updatedAt: nowEpoch() },
    });
  }
}

/**
 * Apply a recorded whole-form snapshot — used by autosave-style checkpoints
 * where the editor saves the full `schema`/`columns` per debounce flush.
 * Restores any of `schema`/`columns` present in `state`.
 */
async function applyStateToForm(
  client: PrismaClient,
  formId: string,
  state: Record<string, unknown>,
): Promise<void> {
  const update: Record<string, unknown> = { updatedAt: nowEpoch() };
  if (Array.isArray(state.schema)) {
    update.schema = state.schema as Prisma.InputJsonValue;
  }
  if (Array.isArray(state.columns)) {
    update.columns = state.columns as Prisma.InputJsonValue;
  }
  // Nothing recognised to restore.
  if (Object.keys(update).length <= 1) return;
  await client.fe_workbench_form.update({
    where: { id: formId },
    data: update as Prisma.fe_workbench_formUpdateInput,
  });
}

/**
 * Apply undo: find the most recent non-undone log entry for the user, restore
 * `beforeState` onto the affected field, mark the entry as undone. Returns the
 * undone entry, or null if nothing to undo.
 */
export async function applyUndo(
  tx: Tx,
  formId: string,
  userId: string,
): Promise<FormEngineFormUndoLogEntry | null> {
  const client = tx as PrismaClient;
  const entry = await client.fe_undo_log.findFirst({
    where: { formId, userId, isUndone: false },
    orderBy: { createdAt: 'desc' },
  });
  if (!entry) return null;

  if (entry.beforeState) {
    const state = entry.beforeState as Record<string, unknown>;
    if (entry.fieldUid) {
      await applyStateToField(client, formId, entry.fieldUid, state);
    } else {
      // Whole-form snapshot (autosave checkpoint) — restore schema/columns.
      await applyStateToForm(client, formId, state);
    }
  }

  const updated = await client.fe_undo_log.update({
    where: { id: entry.id },
    data: { isUndone: true },
  });

  return undoLogRowToDto(updated);
}

/**
 * Apply redo: find the most recently undone log entry for the user, restore
 * `afterState`, mark the entry as not-undone again. Returns the redone entry,
 * or null if nothing to redo.
 */
export async function applyRedo(
  tx: Tx,
  formId: string,
  userId: string,
): Promise<FormEngineFormUndoLogEntry | null> {
  const client = tx as PrismaClient;
  const entry = await client.fe_undo_log.findFirst({
    where: { formId, userId, isUndone: true },
    orderBy: { createdAt: 'desc' },
  });
  if (!entry) return null;

  if (entry.afterState) {
    const state = entry.afterState as Record<string, unknown>;
    if (entry.fieldUid) {
      await applyStateToField(client, formId, entry.fieldUid, state);
    } else {
      // Whole-form snapshot (autosave checkpoint) — restore schema/columns.
      await applyStateToForm(client, formId, state);
    }
  }

  const updated = await client.fe_undo_log.update({
    where: { id: entry.id },
    data: { isUndone: false },
  });

  return undoLogRowToDto(updated);
}

/** List undo log entries for a form (for audit/debugging). */
export async function listUndoLog(
  tx: Tx,
  formId: string,
  limit = 50,
): Promise<FormEngineFormUndoLogEntry[]> {
  const rows = await (tx as PrismaClient).fe_undo_log.findMany({
    where: { formId },
    orderBy: { createdAt: 'desc' },
    take: limit,
  });
  return rows.map(undoLogRowToDto);
}

/** Clear all undo log entries for a form (called when a version is restored). */
export async function clearUndoLog(tx: Tx, formId: string): Promise<void> {
  await (tx as PrismaClient).fe_undo_log.deleteMany({ where: { formId } });
}
