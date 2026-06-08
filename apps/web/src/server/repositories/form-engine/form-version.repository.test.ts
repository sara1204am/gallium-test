import { describe, expect, it, vi } from 'vitest';
import {
  diffFields,
  findVersion,
  listVersions,
  restoreVersion,
  snapshotForm,
} from './form-version.repository';

// Adapted from master. Field shape changes: leaves key on `key` (was `name`)
// and nest `required` under `validators`; models `fe_form_version` /
// `fe_workbench_form`; the field-list column is `schema` (was `fields`); the
// timestamp column is `createdAt` (was `savedAt`); snapshot pins `columns` too.

// ─── diffFields ───────────────────────────────────────────────────────────────

describe('diffFields', () => {
  it('detects added fields', () => {
    const old = [{ uid: 'aabb1234', key: 'q1', type: 'text' }];
    const next = [
      { uid: 'aabb1234', key: 'q1', type: 'text' },
      { uid: 'ccdd5678', key: 'q2', type: 'number' },
    ];
    const diff = diffFields(old, next);
    expect(diff.added).toContain('q2');
    expect(diff.removed).toHaveLength(0);
  });

  it('detects removed fields', () => {
    const old = [
      { uid: 'aabb1234', key: 'q1', type: 'text' },
      { uid: 'ccdd5678', key: 'q2', type: 'number' },
    ];
    const next = [{ uid: 'aabb1234', key: 'q1', type: 'text' }];
    const diff = diffFields(old, next);
    expect(diff.removed).toContain('q2');
  });

  it('detects renamed fields', () => {
    const old = [{ uid: 'aabb1234', key: 'old_name', type: 'text' }];
    const next = [{ uid: 'aabb1234', key: 'new_name', type: 'text' }];
    const diff = diffFields(old, next);
    expect(diff.renamed).toEqual([{ from: 'old_name', to: 'new_name' }]);
  });

  it('detects modified fields (validators change)', () => {
    const old = [{ uid: 'aabb1234', key: 'q1', type: 'text', validators: { required: false } }];
    const next = [{ uid: 'aabb1234', key: 'q1', type: 'text', validators: { required: true } }];
    const diff = diffFields(old, next);
    expect(diff.modified).toContain('q1');
  });

  it('handles empty arrays', () => {
    expect(diffFields([], [])).toEqual({
      added: [],
      removed: [],
      renamed: [],
      modified: [],
    });
  });

  it('handles non-array input gracefully', () => {
    expect(diffFields(null, null).added).toHaveLength(0);
  });

  it('ignores section sentinels', () => {
    const old = [{ type: 'title', text: 'S', style: 'section' }];
    const next = [
      { type: 'title', text: 'S', style: 'section' },
      { uid: 'aabb1234', key: 'q1', type: 'text' },
    ];
    const diff = diffFields(old, next);
    expect(diff.added).toEqual(['q1']);
  });
});

// ─── listVersions ────────────────────────────────────────────────────────────

describe('listVersions', () => {
  it('returns metadata list newest first', async () => {
    const rows = [
      { version: 2, createdAt: new Date('2026-02-01'), notes: 'v2', label: null, schema: [{}, {}], changeSummary: null },
      { version: 1, createdAt: new Date('2026-01-01'), notes: 'v1', label: null, schema: [{}], changeSummary: null },
    ];
    const prisma = {
      fe_form_version: { findMany: vi.fn().mockResolvedValue(rows) },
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
      id: 'fv_1',
      formId: 'form-1',
      version: 3,
      schema: [{ type: 'text', key: 'q1' }],
      columns: [],
      choiceLists: {},
      label: null,
      changeSummary: null,
      notes: 'note',
      createdAt: new Date('2026-03-01'),
      createdBy: null,
    };
    const prisma = {
      fe_form_version: { findUnique: vi.fn().mockResolvedValue(row) },
    };
    const dto = await findVersion(prisma as never, 'form-1', 3);
    expect(dto?.version).toBe(3);
    expect(dto?.notes).toBe('note');
  });

  it('returns null when not found', async () => {
    const prisma = {
      fe_form_version: { findUnique: vi.fn().mockResolvedValue(null) },
    };
    expect(await findVersion(prisma as never, 'form-1', 99)).toBeNull();
  });
});

// ─── snapshotForm ─────────────────────────────────────────────────────────────

describe('snapshotForm', () => {
  it('creates a new version and bumps currentVersion', async () => {
    const formRow = {
      schema: [{ uid: 'aabb1234', type: 'text', key: 'q' }],
      columns: [],
      choiceLists: {},
      currentVersion: 2,
    };
    const prevVersion = { schema: [] };

    const prisma = {
      fe_workbench_form: {
        findUnique: vi.fn().mockResolvedValueOnce(formRow),
        update: vi.fn().mockResolvedValue({ ...formRow, currentVersion: 3 }),
      },
      fe_form_version: {
        findUnique: vi.fn().mockResolvedValue(prevVersion),
        create: vi.fn().mockResolvedValue({ version: 3 }),
      },
    };

    const result = await snapshotForm(prisma as never, 'form-1', { notes: 'my notes' });
    expect(result.version).toBe(3);
    expect(prisma.fe_form_version.create).toHaveBeenCalled();
    expect(prisma.fe_workbench_form.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: 'form-1' } }),
    );
  });

  it('throws when form not found', async () => {
    const prisma = {
      fe_workbench_form: { findUnique: vi.fn().mockResolvedValue(null) },
    };
    await expect(snapshotForm(prisma as never, 'bad-id', {})).rejects.toThrow();
  });
});

// ─── restoreVersion ───────────────────────────────────────────────────────────

describe('restoreVersion', () => {
  it('overwrites form and appends a new version', async () => {
    const oldVersion = {
      schema: [{ uid: 'aabb1234', key: 'q', type: 'text' }],
      columns: [],
      choiceLists: {},
    };
    const formRow = { currentVersion: 5 };

    const prisma = {
      fe_form_version: {
        findUnique: vi.fn().mockResolvedValue(oldVersion),
        create: vi.fn().mockResolvedValue({ version: 6 }),
      },
      fe_workbench_form: {
        findUnique: vi.fn().mockResolvedValue(formRow),
        update: vi.fn().mockResolvedValue({}),
      },
    };

    const result = await restoreVersion(prisma as never, 'form-1', 2);
    expect(result.restoredFrom).toBe(2);
    expect(result.version).toBe(6);
    expect(prisma.fe_form_version.create).toHaveBeenCalledWith({
      data: expect.objectContaining({ notes: 'Restored from v2', version: 6 }),
    });
  });

  it('throws when target version not found', async () => {
    const prisma = {
      fe_form_version: { findUnique: vi.fn().mockResolvedValue(null) },
    };
    await expect(restoreVersion(prisma as never, 'form-1', 99)).rejects.toThrow();
  });
});
