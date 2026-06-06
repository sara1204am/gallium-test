import { describe, it, expect, vi } from 'vitest';
import {
  createTemplate,
  listMyTemplates,
  listOfficeSharedTemplates,
  getTemplate,
  deleteTemplate,
} from './data-import-template.service';
import { NotFoundError, BadRequestError, ForbiddenError } from '../http/errors';

const fakeRow = {
  id: 't1',
  ownerId: 'u1',
  officeId: 'o1',
  name: 'My Template',
  entityType: 'beneficiary',
  level: 'SINGLE',
  parentMapping: null,
  childMapping: null,
  isSharedWithOffice: true,
  createdAt: new Date('2025-01-01'),
  updatedAt: 1000,
};

function mockPrisma(overrides: Record<string, unknown> = {}) {
  return {
    data_import_template: {
      findMany: vi.fn().mockResolvedValue([fakeRow]),
      findUnique: vi.fn().mockResolvedValue(fakeRow),
      create: vi.fn().mockResolvedValue(fakeRow),
      delete: vi.fn().mockResolvedValue({ id: 't1' }),
      ...overrides,
    },
    user: { findUnique: vi.fn().mockResolvedValue({ id: 'u1' }) },
    user_office: { findMany: vi.fn().mockResolvedValue([{ officeId: 'o1' }]) },
  } as any;
}

const ctx = { prisma: mockPrisma(), logger: { warn: vi.fn() } } as any;

describe('createTemplate', () => {
  it('creates a template successfully', async () => {
    const result = await createTemplate(ctx, 'u1', {
      name: 'My Template',
      entityType: 'beneficiary',
      isSharedWithOffice: true,
    });
    expect(result.id).toBe('t1');
    expect(result.name).toBe('My Template');
  });

  it('throws for empty name', async () => {
    await expect(createTemplate(ctx, 'u1', { name: '', entityType: 'beneficiary' })).rejects.toBeInstanceOf(BadRequestError);
  });
});

describe('listMyTemplates', () => {
  it('returns user templates', async () => {
    const result = await listMyTemplates(ctx, 'u1');
    expect(result).toHaveLength(1);
    expect(result[0]?.ownerId).toBe('u1');
  });
});

describe('listOfficeSharedTemplates', () => {
  it('returns office-shared templates', async () => {
    const result = await listOfficeSharedTemplates(ctx, 'o1');
    expect(result).toHaveLength(1);
    expect(result[0]?.isSharedWithOffice).toBe(true);
  });
});

describe('getTemplate', () => {
  it('returns template by id', async () => {
    const result = await getTemplate(ctx, 't1');
    expect(result.id).toBe('t1');
  });

  it('throws NotFoundError for missing template', async () => {
    const emptyCtx = { prisma: { data_import_template: { findUnique: vi.fn().mockResolvedValue(null) } }, logger: { warn: vi.fn() } } as any;
    await expect(getTemplate(emptyCtx, 'missing')).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe('deleteTemplate', () => {
  it('throws ForbiddenError when not owner and not admin', async () => {
    const otherCtx = { prisma: { data_import_template: { findUnique: vi.fn().mockResolvedValue(fakeRow), delete: vi.fn() } }, logger: { warn: vi.fn() } } as any;
    await expect(deleteTemplate(otherCtx, 't1', 'other-user', ['editor'])).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('deletes when caller is owner', async () => {
    const result = await deleteTemplate(ctx, 't1', 'u1', ['editor']);
    expect(result).toEqual({ ok: true });
  });
});
