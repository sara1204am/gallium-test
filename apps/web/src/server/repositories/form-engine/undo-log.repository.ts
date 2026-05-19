/**
 * Form Engine — UndoLog repository
 *
 * Manages `form_engine_form_undo_log`: per-field operation history for
 * Cmd+Z / Cmd+Y in the form editor. Operations:
 *  - Append a log entry (called by the autosave path in workbench-form.service)
 *  - Query undo status (can-undo / can-redo counts)
 *  - Undo: apply the most recent non-undone entry's `beforeState`, mark it
 *    as undone
 *  - Redo: un-apply (reapply `afterState`) the most recently undone entry
 *
 * The `userId` field carries the JWT `sub` claim — no FK to the `user` table
 * because auth is orthogonal to the Form Engine scope.
 *
 * Query logic ported from:
 *   casper-zn45/backend/src/routes/form-engine-author/index.ts
 *   (GET /undo-status, POST /undo, POST /redo and the surrounding commentary)
 *   Casper's api/crud.py:_apply_undo_state is the Python reference.
 */

import { Prisma } from '@prisma/client';
import type { PrismaClient } from '@prisma/client';
import type { FormEngineFormUndoLogEntry } from '@ga10/shared';

type Tx = PrismaClient | Parameters<Parameters<PrismaClient['$transaction']>[0]>[0];

// ─── Row → shared type ────────────────────────────────────────────────────────

type UndoLogRow = Awaited<
  ReturnType<PrismaClient['form_engine_form_undo_log']['findFirst']>
>;

export function undoLogRowToDto(r: NonNullable<UndoLogRow>): FormEngineFormUndoLogEntry {
  return {
    id: r.id,
    formId: r.formId,
    userId: r.userId ?? null,
    userName: r.userName ?? null,
    createdAt: r.createdAt.toISOString(),
    opType: r.opType,
    fieldUid: r.fieldUid ?? null,
    beforeState: r.beforeState ? (r.beforeState as Record<string, unknown>) : null,
    afterState: r.afterState ? (r.afterState as Record<string, unknown>) : null,
    description: r.description,
    isUndone: r.isUndone,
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
  const [nextUndo, nextRedo] = await Promise.all([
    // Most recent non-undone entry for this user
    (tx as PrismaClient).form_engine_form_undo_log.findFirst({
      where: { formId, userId, isUndone: false },
      orderBy: { createdAt: 'desc' },
      select: { description: true },
    }),
    // Most recent undone entry for this user
    (tx as PrismaClient).form_engine_form_undo_log.findFirst({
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
  const row = await (tx as PrismaClient).form_engine_form_undo_log.create({
    data: {
      formId: data.formId,
      userId: data.userId ?? null,
      userName: data.userName ?? null,
      opType: data.opType,
      fieldUid: data.fieldUid ?? null,
      beforeState: data.beforeState !== undefined && data.beforeState !== null
        ? (data.beforeState as Prisma.InputJsonValue)
        : Prisma.DbNull,
      afterState: data.afterState !== undefined && data.afterState !== null
        ? (data.afterState as Prisma.InputJsonValue)
        : Prisma.DbNull,
      description: data.description ?? '',
      isUndone: false,
    },
  });
  return undoLogRowToDto(row);
}

// ─── Undo / Redo ──────────────────────────────────────────────────────────────

/**
 * Apply undo: find the most recent non-undone log entry for the user,
 * restore `beforeState` onto the affected field in the live form, and mark
 * the entry as undone.
 *
 * Returns the log entry that was undone, or null if nothing to undo.
 */
export async function applyUndo(
  tx: Tx,
  formId: string,
  userId: string,
): Promise<FormEngineFormUndoLogEntry | null> {
  const entry = await (tx as PrismaClient).form_engine_form_undo_log.findFirst({
    where: { formId, userId, isUndone: false },
    orderBy: { createdAt: 'desc' },
  });
  if (!entry) return null;

  // Apply beforeState to the live form field
  if (entry.fieldUid && entry.beforeState) {
    const form = await (tx as PrismaClient).form_engine_workbench_form.findUnique({
      where: { id: formId },
      select: { fields: true },
    });
    if (form) {
      const fields = Array.isArray(form.fields)
        ? (form.fields as Array<Record<string, unknown>>)
        : [];
      let changed = false;
      for (const f of fields) {
        if (f && typeof f === 'object' && f.uid === entry.fieldUid) {
          const before = entry.beforeState as Record<string, unknown>;
          Object.assign(f, before);
          changed = true;
          break;
        }
      }
      if (changed) {
        await (tx as PrismaClient).form_engine_workbench_form.update({
          where: { id: formId },
          data: { fields: fields as Prisma.InputJsonValue, updatedAt: new Date() },
        });
      }
    }
  }

  const updated = await (tx as PrismaClient).form_engine_form_undo_log.update({
    where: { id: entry.id },
    data: { isUndone: true },
  });

  return undoLogRowToDto(updated);
}

/**
 * Apply redo: find the most recently undone log entry for the user,
 * restore `afterState` onto the affected field, and mark the entry as
 * not-undone again.
 *
 * Returns the log entry that was redone, or null if nothing to redo.
 */
export async function applyRedo(
  tx: Tx,
  formId: string,
  userId: string,
): Promise<FormEngineFormUndoLogEntry | null> {
  const entry = await (tx as PrismaClient).form_engine_form_undo_log.findFirst({
    where: { formId, userId, isUndone: true },
    orderBy: { createdAt: 'desc' },
  });
  if (!entry) return null;

  if (entry.fieldUid && entry.afterState) {
    const form = await (tx as PrismaClient).form_engine_workbench_form.findUnique({
      where: { id: formId },
      select: { fields: true },
    });
    if (form) {
      const fields = Array.isArray(form.fields)
        ? (form.fields as Array<Record<string, unknown>>)
        : [];
      let changed = false;
      for (const f of fields) {
        if (f && typeof f === 'object' && f.uid === entry.fieldUid) {
          const after = entry.afterState as Record<string, unknown>;
          Object.assign(f, after);
          changed = true;
          break;
        }
      }
      if (changed) {
        await (tx as PrismaClient).form_engine_workbench_form.update({
          where: { id: formId },
          data: { fields: fields as Prisma.InputJsonValue, updatedAt: new Date() },
        });
      }
    }
  }

  const updated = await (tx as PrismaClient).form_engine_form_undo_log.update({
    where: { id: entry.id },
    data: { isUndone: false },
  });

  return undoLogRowToDto(updated);
}

/** Replay all undo log entries for a form (for audit/debugging). */
export async function listUndoLog(
  tx: Tx,
  formId: string,
  limit = 50,
): Promise<FormEngineFormUndoLogEntry[]> {
  const rows = await (tx as PrismaClient).form_engine_form_undo_log.findMany({
    where: { formId },
    orderBy: { createdAt: 'desc' },
    take: limit,
  });
  return rows.map(undoLogRowToDto);
}

/** Clear all undo log entries for a form (called when a version is restored). */
export async function clearUndoLog(tx: Tx, formId: string): Promise<void> {
  await (tx as PrismaClient).form_engine_form_undo_log.deleteMany({
    where: { formId },
  });
}
