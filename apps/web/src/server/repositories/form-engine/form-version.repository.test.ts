import { describe, expect, it, vi } from 'vitest';
import {
  diffFields,
  listVersions,
  findVersion,
  snapshotForm,
  restoreVersion,
} from './form-version.repository';

// ─── diffFields ───────────────────────────────────────────────────────────────

describe('diffFields', () => {
  it('detects added fields', () => {
    const old = [{ uid: 'aabb1234', name: 'q1', type: 'text' }];
    const next = [
      { uid: 'aabb1234', name: 'q1', type: 'text' },
      { uid: 'ccdd5678', name: 'q2', type: 'number' },
    ];
    const diff = diffFields(old, next);
    expect(diff.added).toContain('q2');
    expect(diff.removed).toHaveLength(0);
  });

  it('detects removed fields', () => {
    const old = [
      { uid: 'aabb1234', name: 'q1', type: 'text' },
      { uid: 'ccdd5678', name: 'q2', type: 'number' },
    ];
    const next = [{ uid: 'aabb1234', name: 'q1', type: 'text' }];
    const diff = diffFields(old, next);
    expect(diff.removed).toContain('q2');
  });

  it('detects renamed fields', () => {
    const old = [{ uid: 'aabb1234', name: 'old_name', type: 'text' }];
    const next = [{ uid: 'aabb1234', name: 'new_name', type: 'text' }];
    const diff = diffFields(old, next);
    expect(diff.renamed).toEqual([{ from: 'old_name', to: 'new_name' }]);
  });

  it('detects modified fields', () => {
    const old = [{ uid: 'aabb1234', name: 'q1', type: 'text', required: false }];
    const next = [{ uid: 'aabb1234', name: 'q1', type: 'text', required: true }];
    const diff = diffFields(old, next);
    expect(diff.modified).toContain('q1');
  });

  it('handles empty arrays', () => {
    const diff = diffFields([], []);
    expect(diff).toEqual({ added: [], removed: [], renamed: [], modified: [] });
  });

  it('handles non-array input gracefully', () => {
    const diff = diffFields(null, null);
    expect(diff.added).toHaveLength(0);
  });
});

// ─── listVersions ────────────────────────────────────────────────────────────

describe('listVersions', () => {
  it('returns metadata list newest first', async () => {
    const rows = [
      { version: 2, savedAt: new Date('2026-02-01'), notes: 'v2', fields: [{}, {}], changeSummary: null },
      { version: 1, savedAt: new Date('2026-01-01'), notes: 'v1', fields: [{}], changeSummary: null },
    ];
    const prisma = {
      form_engine_form_version: { findMany: vi.fn().mockResolvedValue(rows) },
    };
    const result = await listVersions(prisma as never, 'form-1');
    expect(result[0]?.version).toBe(2);
    expect(result[0]?.fieldCount).toBe(2);
    expect(result[1]?.fieldCount).toBe(1);
  });
});

// ─── findVersion ─────────────────────────────────────────────────────────────

describe('findVersion', () => {
  it('returns the version DTO when found', async () => {
    const row = {
      id: 10,
      formId: 'form-1',
      version: 3,
      fields: [{ type: 'text', key: 'q1' }],
      choiceLists: {},
      changeSummary: null,
      notes: 'note',
      savedAt: new Date('2026-03-01'),
    };
    const prisma = {
      form_engine_form_version: { findUnique: vi.fn().mockResolvedValue(row) },
    };
    const dto = await findVersion(prisma as never, 'form-1', 3);
    expect(dto?.version).toBe(3);
    expect(dto?.notes).toBe('note');
  });

  it('returns null when not found', async () => {
    const prisma = {
      form_engine_form_version: { findUnique: vi.fn().mockResolvedValue(null) },
    };
    expect(await findVersion(prisma as never, 'form-1', 99)).toBeNull();
  });
});

// ─── snapshotForm ─────────────────────────────────────────────────────────────

describe('snapshotForm', () => {
  it('creates a new version and bumps currentVersion', async () => {
    const formRow = {
      fields: [{ uid: 'aabb1234', type: 'text', key: 'q' }],
      choiceLists: {},
      currentVersion: 2,
    };
    const prevVersion = { fields: [] };

    const prisma = {
      form_engine_workbench_form: {
        findUnique: vi
          .fn()
          .mockResolvedValueOnce(formRow)
          .mockResolvedValueOnce(null),
        update: vi.fn().mockResolvedValue({ ...formRow, currentVersion: 3 }),
      },
      form_engine_form_version: {
        findUnique: vi.fn().mockResolvedValue(prevVersion),
        create: vi.fn().mockResolvedValue({ version: 3 }),
      },
    };

    const result = await snapshotForm(prisma as never, 'form-1', 'my notes');
    expect(result.version).toBe(3);
    expect(prisma.form_engine_form_version.create).toHaveBeenCalled();
    expect(prisma.form_engine_workbench_form.update).toHaveBeenCalledWith({
      where: { id: 'form-1' },
      data: { currentVersion: 3 },
    });
  });

  it('throws when form not found', async () => {
    const prisma = {
      form_engine_workbench_form: { findUnique: vi.fn().mockResolvedValue(null) },
    };
    await expect(snapshotForm(prisma as never, 'bad-id', '')).rejects.toThrow();
  });
});

// ─── restoreVersion ───────────────────────────────────────────────────────────

describe('restoreVersion', () => {
  it('overwrites form and appends a new version', async () => {
    const oldVersion = { fields: [{ uid: 'aabb1234', key: 'q', type: 'text' }], choiceLists: {} };
    const formRow = { currentVersion: 5 };

    const prisma = {
      form_engine_form_version: {
        findUnique: vi.fn().mockResolvedValue(oldVersion),
        create: vi.fn().mockResolvedValue({ version: 6 }),
      },
      form_engine_workbench_form: {
        findUnique: vi.fn().mockResolvedValue(formRow),
        update: vi.fn().mockResolvedValue({}),
      },
    };

    const result = await restoreVersion(prisma as never, 'form-1', 2);
    expect(result.restoredFrom).toBe(2);
    expect(result.version).toBe(6);
    expect(prisma.form_engine_form_version.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ notes: 'Restored from v2', version: 6 }),
    });
  });

  it('throws when target version not found', async () => {
    const prisma = {
      form_engine_form_version: { findUnique: vi.fn().mockResolvedValue(null) },
    };
    await expect(restoreVersion(prisma as never, 'form-1', 99)).rejects.toThrow();
  });
});
