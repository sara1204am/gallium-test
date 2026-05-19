import { describe, expect, it, vi } from 'vitest';
import {
  getUndoStatus,
  appendUndoEntry,
  applyUndo,
  applyRedo,
  listUndoLog,
} from './undo-log.repository';

// ─── Fixtures ─────────────────────────────────────────────────────────────────

const logRow = {
  id: 1,
  formId: 'form-1',
  userId: 'user-42',
  userName: 'Alice',
  createdAt: new Date('2026-01-01T12:00:00Z'),
  opType: 'field_update',
  fieldUid: 'aabb1234',
  beforeState: { type: 'text' },
  afterState: { type: 'number' },
  description: 'Changed type',
  isUndone: false,
};

// ─── getUndoStatus ────────────────────────────────────────────────────────────

describe('getUndoStatus', () => {
  it('returns canUndo=true when there is a non-undone entry', async () => {
    const prisma = {
      form_engine_form_undo_log: {
        findFirst: vi.fn()
          .mockResolvedValueOnce({ description: 'Changed type' }) // nextUndo
          .mockResolvedValueOnce(null),                            // nextRedo
      },
    };
    const status = await getUndoStatus(prisma as never, 'form-1', 'user-42');
    expect(status.canUndo).toBe(true);
    expect(status.canRedo).toBe(false);
    expect(status.nextUndoDescription).toBe('Changed type');
  });

  it('returns canRedo=true when there is an undone entry', async () => {
    const prisma = {
      form_engine_form_undo_log: {
        findFirst: vi.fn()
          .mockResolvedValueOnce(null)                             // no undo
          .mockResolvedValueOnce({ description: 'Redo me' }),     // nextRedo
      },
    };
    const status = await getUndoStatus(prisma as never, 'form-1', 'user-42');
    expect(status.canUndo).toBe(false);
    expect(status.canRedo).toBe(true);
    expect(status.nextRedoDescription).toBe('Redo me');
  });
});

// ─── appendUndoEntry ─────────────────────────────────────────────────────────

describe('appendUndoEntry', () => {
  it('creates a log entry and returns the DTO', async () => {
    const prisma = {
      form_engine_form_undo_log: { create: vi.fn().mockResolvedValue(logRow) },
    };
    const dto = await appendUndoEntry(prisma as never, {
      formId: 'form-1',
      userId: 'user-42',
      opType: 'field_update',
      fieldUid: 'aabb1234',
      beforeState: { type: 'text' },
      afterState: { type: 'number' },
      description: 'Changed type',
    });
    expect(dto.opType).toBe('field_update');
    expect(dto.isUndone).toBe(false);
    expect(prisma.form_engine_form_undo_log.create).toHaveBeenCalledOnce();
  });
});

// ─── applyUndo ────────────────────────────────────────────────────────────────

describe('applyUndo', () => {
  it('returns null when nothing to undo', async () => {
    const prisma = {
      form_engine_form_undo_log: { findFirst: vi.fn().mockResolvedValue(null) },
    };
    const result = await applyUndo(prisma as never, 'form-1', 'user-42');
    expect(result).toBeNull();
  });

  it('applies beforeState to the field and marks entry as undone', async () => {
    const formRow = {
      fields: [{ uid: 'aabb1234', type: 'number', key: 'q' }],
    };
    const updateFormMock = vi.fn().mockResolvedValue({});
    const updateLogMock = vi.fn().mockResolvedValue({ ...logRow, isUndone: true });

    const prisma = {
      form_engine_form_undo_log: {
        findFirst: vi.fn().mockResolvedValue(logRow),
        update: updateLogMock,
      },
      form_engine_workbench_form: {
        findUnique: vi.fn().mockResolvedValue(formRow),
        update: updateFormMock,
      },
    };

    const result = await applyUndo(prisma as never, 'form-1', 'user-42');
    expect(result?.isUndone).toBe(true);
    // The field should have been overwritten with beforeState
    expect(updateFormMock).toHaveBeenCalledOnce();
    const formCall = updateFormMock.mock.calls[0] as Array<{ data: { fields: Array<Record<string, unknown>> } }>;
    const updatedFields = formCall[0]?.data.fields ?? [];
    expect(updatedFields[0]?.type).toBe('text'); // restored from beforeState
    // Entry should be marked undone
    expect(updateLogMock).toHaveBeenCalledWith({ where: { id: 1 }, data: { isUndone: true } });
  });
});

// ─── applyRedo ────────────────────────────────────────────────────────────────

describe('applyRedo', () => {
  it('returns null when nothing to redo', async () => {
    const prisma = {
      form_engine_form_undo_log: { findFirst: vi.fn().mockResolvedValue(null) },
    };
    expect(await applyRedo(prisma as never, 'form-1', 'user-42')).toBeNull();
  });

  it('applies afterState and un-marks the entry', async () => {
    const undoneRow = { ...logRow, isUndone: true };
    const formRow = { fields: [{ uid: 'aabb1234', type: 'text', key: 'q' }] };
    const updateFormMock = vi.fn().mockResolvedValue({});
    const updateLogMock = vi.fn().mockResolvedValue({ ...undoneRow, isUndone: false });

    const prisma = {
      form_engine_form_undo_log: {
        findFirst: vi.fn().mockResolvedValue(undoneRow),
        update: updateLogMock,
      },
      form_engine_workbench_form: {
        findUnique: vi.fn().mockResolvedValue(formRow),
        update: updateFormMock,
      },
    };

    const result = await applyRedo(prisma as never, 'form-1', 'user-42');
    expect(result?.isUndone).toBe(false);
    const redoCall = updateFormMock.mock.calls[0] as Array<{ data: { fields: Array<Record<string, unknown>> } }>;
    const redoFields = redoCall[0]?.data.fields ?? [];
    expect(redoFields[0]?.type).toBe('number'); // restored from afterState
  });
});

// ─── listUndoLog ──────────────────────────────────────────────────────────────

describe('listUndoLog', () => {
  it('returns mapped DTOs', async () => {
    const prisma = {
      form_engine_form_undo_log: { findMany: vi.fn().mockResolvedValue([logRow]) },
    };
    const result = await listUndoLog(prisma as never, 'form-1');
    expect(result).toHaveLength(1);
    expect(result[0]?.opType).toBe('field_update');
  });
});
