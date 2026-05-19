import { describe, expect, it, vi } from 'vitest';
import {
  catalogRowToDto,
  findCatalogsByProject,
  findCatalogById,
  createCatalog,
  updateCatalog,
  deleteCatalog,
} from './catalog.repository';

// ─── Fixtures ─────────────────────────────────────────────────────────────────

const catalogRow = {
  id: 'cat-1',
  projectId: 'proj-1',
  componentId: null,
  name: 'Countries',
  description: 'Country list',
  uid: 'ab12cd34',
  options: [{ uid: 'opt1uid0', value: 'US', label: { en: 'United States' } }],
  aliases: ['country_list'],
  editable: true,
  title: null,
  note: null,
  createdAt: new Date('2026-01-01T00:00:00Z'),
  updatedAt: new Date('2026-01-02T00:00:00Z'),
};

// ─── catalogRowToDto ──────────────────────────────────────────────────────────

describe('catalogRowToDto', () => {
  it('maps all fields', () => {
    const dto = catalogRowToDto(catalogRow);
    expect(dto.id).toBe('cat-1');
    expect(dto.uid).toBe('ab12cd34');
    expect(dto.options).toHaveLength(1);
    expect(dto.aliases).toContain('country_list');
    expect(dto.editable).toBe(true);
  });

  it('defaults options and aliases to empty arrays', () => {
    const dto = catalogRowToDto({ ...catalogRow, options: null, aliases: null } as never);
    expect(dto.options).toEqual([]);
    expect(dto.aliases).toEqual([]);
  });
});

// ─── findCatalogsByProject ────────────────────────────────────────────────────

describe('findCatalogsByProject', () => {
  it('calls findMany with projectId and returns mapped DTOs', async () => {
    const prisma = {
      form_engine_catalog: { findMany: vi.fn().mockResolvedValue([catalogRow]) },
    };
    const result = await findCatalogsByProject(prisma as never, 'proj-1');
    expect(result).toHaveLength(1);
    expect(result[0]?.name).toBe('Countries');
    const call = (prisma.form_engine_catalog.findMany as ReturnType<typeof vi.fn>).mock.calls[0]?.[0] as { where: Record<string, unknown> };
    expect(call?.where.projectId).toBe('proj-1');
    expect(call?.where.componentId).toBeUndefined();
  });

  it('includes componentId filter when supplied', async () => {
    const prisma = {
      form_engine_catalog: { findMany: vi.fn().mockResolvedValue([]) },
    };
    await findCatalogsByProject(prisma as never, 'proj-1', 'cmp-1');
    const call2 = (prisma.form_engine_catalog.findMany as ReturnType<typeof vi.fn>).mock.calls[0]?.[0] as { where: Record<string, unknown> };
    expect(call2?.where.componentId).toBe('cmp-1');
  });
});

// ─── findCatalogById ──────────────────────────────────────────────────────────

describe('findCatalogById', () => {
  it('returns the DTO when found', async () => {
    const prisma = {
      form_engine_catalog: { findFirst: vi.fn().mockResolvedValue(catalogRow) },
    };
    const dto = await findCatalogById(prisma as never, 'proj-1', 'cat-1');
    expect(dto?.id).toBe('cat-1');
  });

  it('returns null when not found', async () => {
    const prisma = {
      form_engine_catalog: { findFirst: vi.fn().mockResolvedValue(null) },
    };
    expect(await findCatalogById(prisma as never, 'proj-1', 'x')).toBeNull();
  });
});

// ─── createCatalog ────────────────────────────────────────────────────────────

describe('createCatalog', () => {
  it('mints a UID and creates the catalog', async () => {
    const prisma = {
      form_engine_workbench_form: { findMany: vi.fn().mockResolvedValue([]) },
      form_engine_catalog: {
        findMany: vi.fn().mockResolvedValue([]),
        create: vi.fn().mockResolvedValue(catalogRow),
      },
    };
    const dto = await createCatalog(prisma as never, {
      projectId: 'proj-1',
      name: 'Countries',
    });
    expect(prisma.form_engine_catalog.create).toHaveBeenCalledOnce();
    const createCall = (prisma.form_engine_catalog.create as ReturnType<typeof vi.fn>).mock.calls[0]?.[0] as { data: Record<string, unknown> } | undefined;
    expect(createCall?.data.uid).toBeTruthy(); // UID was minted
    expect(createCall?.data.name).toBe('Countries');
    expect(dto.name).toBe('Countries');
  });
});

// ─── updateCatalog ────────────────────────────────────────────────────────────

describe('updateCatalog', () => {
  it('updates name and returns DTO', async () => {
    const updated = { ...catalogRow, name: 'New Name' };
    const prisma = {
      form_engine_catalog: { update: vi.fn().mockResolvedValue(updated) },
    };
    const dto = await updateCatalog(prisma as never, 'cat-1', { name: 'New Name' });
    expect(dto.name).toBe('New Name');
  });

  it('stamps option UIDs when options are provided', async () => {
    const prisma = {
      form_engine_workbench_form: { findMany: vi.fn().mockResolvedValue([]) },
      form_engine_catalog: {
        findMany: vi.fn().mockResolvedValue([]),
        update: vi.fn().mockResolvedValue(catalogRow),
      },
    };
    await updateCatalog(prisma as never, 'cat-1', {
      options: [{ value: 'US', label: { en: 'United States' } }],
    });
    const updateCall1 = (prisma.form_engine_catalog.update as ReturnType<typeof vi.fn>).mock.calls[0]?.[0] as { data: { options: Array<Record<string, unknown>> } } | undefined;
    const firstOpt = updateCall1?.data.options[0];
    expect(firstOpt?.uid).toBeTruthy();
  });

  it('cleans title/note (trims, empty → null)', async () => {
    const prisma = {
      form_engine_catalog: { update: vi.fn().mockResolvedValue(catalogRow) },
    };
    await updateCatalog(prisma as never, 'cat-1', { title: '  ', note: 'ok' });
    const updateCall2 = (prisma.form_engine_catalog.update as ReturnType<typeof vi.fn>).mock.calls[0]?.[0] as { data: Record<string, unknown> } | undefined;
    expect(updateCall2?.data.title).toBeNull();
    expect(updateCall2?.data.note).toBe('ok');
  });
});

// ─── deleteCatalog ────────────────────────────────────────────────────────────

describe('deleteCatalog', () => {
  it('strips catalogRef from forms and deletes the catalog', async () => {
    const formWithRef = {
      id: 'form-1',
      fields: [{ uid: 'f1uid123', type: 'select', key: 'country', catalogRef: 'cat-1' }],
    };
    const updateMock = vi.fn().mockResolvedValue({});
    const prisma = {
      form_engine_workbench_form: {
        findMany: vi.fn().mockResolvedValue([formWithRef]),
        update: updateMock,
      },
      form_engine_catalog: {
        deleteMany: vi.fn().mockResolvedValue({ count: 1 }),
      },
    };
    await deleteCatalog(prisma as never, 'proj-1', 'cat-1');
    // Form update was called to strip the catalogRef
    expect(updateMock).toHaveBeenCalledOnce();
    const deleteCall = updateMock.mock.calls[0]?.[0] as { data: { fields: Array<Record<string, unknown>> } } | undefined;
    const updatedFields = deleteCall?.data.fields ?? [];
    expect(updatedFields[0]?.catalogRef).toBeUndefined();
    // Catalog was deleted
    expect(prisma.form_engine_catalog.deleteMany).toHaveBeenCalledWith({
      where: { id: 'cat-1', projectId: 'proj-1' },
    });
  });

  it('skips form update when no forms reference the catalog', async () => {
    const formWithoutRef = { id: 'form-1', fields: [{ type: 'text', key: 'q' }] };
    const updateMock = vi.fn();
    const prisma = {
      form_engine_workbench_form: {
        findMany: vi.fn().mockResolvedValue([formWithoutRef]),
        update: updateMock,
      },
      form_engine_catalog: { deleteMany: vi.fn().mockResolvedValue({}) },
    };
    await deleteCatalog(prisma as never, 'proj-1', 'cat-1');
    expect(updateMock).not.toHaveBeenCalled();
  });
});
