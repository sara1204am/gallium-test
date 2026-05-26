import { describe, expect, it, vi } from 'vitest';
import { applyRedo, applyUndo, getUndoStatus } from './undo-log.repository';

// Light pure-mock tests around the undo-log repository — locks in the contract
// the editor relies on:
//   • R9.1 — `getUndoStatus` reports `canUndo: true` when a non-undone autosave
//     checkpoint exists for the user (so the toolbar Undo button enables);
//   • `applyUndo` restores the recorded `beforeState.schema`/`columns` onto the
//     live `fe_workbench_form` row when the entry has no `fieldUid` (the
//     whole-form snapshot path that autosave checkpoints write);
//   • `applyRedo` mirrors that with `afterState`.

describe('getUndoStatus', () => {
  it('reports canUndo when a non-undone autosave entry exists for the user', async () => {
    const prisma = {
      fe_undo_log: {
        findFirst: vi
          .fn()
          // First call: nextUndo (where isUndone=false) — returns a row.
          .mockResolvedValueOnce({ description: 'Schema autosave' })
          // Second call: nextRedo (where isUndone=true) — none.
          .mockResolvedValueOnce(null),
      },
    };
    const status = await getUndoStatus(prisma as never, 'frm_1', 'usr_1');
    expect(status.canUndo).toBe(true);
    expect(status.canRedo).toBe(false);
  });
});

describe('applyUndo (whole-form snapshot)', () => {
  it('restores schema + columns from beforeState when no fieldUid is recorded', async () => {
    const entry = {
      id: 'log_1',
      formId: 'frm_1',
      userId: 'usr_1',
      userName: 'u@e.com',
      opType: 'autosave',
      fieldUid: null,
      beforeState: {
        schema: [{ uid: 'aabb1234', type: 'text', key: 'q1' }],
        columns: [],
      },
      afterState: { schema: [], columns: [] },
      description: 'Schema autosave',
      isUndone: false,
      createdAt: new Date('2026-05-25'),
    };
    const formUpdate = vi.fn().mockResolvedValue(undefined);
    const logUpdate = vi.fn().mockResolvedValue({ ...entry, isUndone: true });
    const prisma = {
      fe_undo_log: {
        findFirst: vi.fn().mockResolvedValue(entry),
        update: logUpdate,
      },
      fe_workbench_form: { update: formUpdate },
    };

    const result = await applyUndo(prisma as never, 'frm_1', 'usr_1');
    expect(result).not.toBeNull();
    // Restored schema/columns onto the live form…
    expect(formUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'frm_1' } }),
    );
    const args = formUpdate.mock.calls[0]![0] as {
      data: Record<string, unknown>;
    };
    expect(args.data.schema).toEqual([
      { uid: 'aabb1234', type: 'text', key: 'q1' },
    ]);
    expect(args.data.columns).toEqual([]);
    // …and flipped the log entry to undone.
    expect(logUpdate).toHaveBeenCalledWith(
      expect.objectContaining({ data: { isUndone: true } }),
    );
  });

  it('returns null when nothing is left to undo', async () => {
    const prisma = {
      fe_undo_log: { findFirst: vi.fn().mockResolvedValue(null) },
    };
    expect(await applyUndo(prisma as never, 'frm_1', 'usr_1')).toBeNull();
  });
});

describe('applyRedo (whole-form snapshot)', () => {
  it('restores schema from afterState when no fieldUid is recorded', async () => {
    const entry = {
      id: 'log_1',
      formId: 'frm_1',
      userId: 'usr_1',
      userName: 'u@e.com',
      opType: 'autosave',
      fieldUid: null,
      beforeState: { schema: [] },
      afterState: { schema: [{ uid: 'ccdd5678', type: 'text', key: 'q2' }] },
      description: 'Schema autosave',
      isUndone: true,
      createdAt: new Date('2026-05-25'),
    };
    const formUpdate = vi.fn().mockResolvedValue(undefined);
    const prisma = {
      fe_undo_log: {
        findFirst: vi.fn().mockResolvedValue(entry),
        update: vi.fn().mockResolvedValue({ ...entry, isUndone: false }),
      },
      fe_workbench_form: { update: formUpdate },
    };

    await applyRedo(prisma as never, 'frm_1', 'usr_1');
    const args = formUpdate.mock.calls[0]![0] as {
      data: Record<string, unknown>;
    };
    expect(args.data.schema).toEqual([
      { uid: 'ccdd5678', type: 'text', key: 'q2' },
    ]);
  });
});
