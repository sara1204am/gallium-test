import { describe, expect, it, vi, beforeEach } from 'vitest';
import {
  resolveSingletonProjectId,
  findProject,
  findProjectById,
  createProject,
  updateProject,
  setActiveComponent,
  projectRowToDto,
} from './project.repository';

// ─── Shared mock data ─────────────────────────────────────────────────────────

const projectRow = {
  id: 'proj-1',
  name: 'Test Project',
  code: 'tp',
  description: 'Desc',
  languages: ['en', 'fr'],
  defaultLanguage: 'en',
  activeComponentId: null,
  createdAt: new Date('2026-01-01T00:00:00Z'),
  updatedAt: new Date('2026-01-02T00:00:00Z'),
};

function makePrisma(overrides: Record<string, unknown> = {}) {
  return {
    form_engine_project: {
      findFirst: vi.fn().mockResolvedValue(projectRow),
      findUnique: vi.fn().mockResolvedValue(projectRow),
      create: vi.fn().mockResolvedValue(projectRow),
      update: vi.fn().mockImplementation(({ data }: { data: Record<string, unknown> }) =>
        Promise.resolve({ ...projectRow, ...data }),
      ),
      ...overrides,
    },
  };
}

// ─── projectRowToDto ─────────────────────────────────────────────────────────

describe('projectRowToDto', () => {
  it('maps all fields correctly', () => {
    const dto = projectRowToDto(projectRow);
    expect(dto.id).toBe('proj-1');
    expect(dto.languages).toEqual(['en', 'fr']);
    expect(dto.createdAt).toBe('2026-01-01T00:00:00.000Z');
    expect(dto.activeComponentId).toBeNull();
  });
});

// ─── resolveSingletonProjectId ────────────────────────────────────────────────

describe('resolveSingletonProjectId', () => {
  it('returns the first project id', async () => {
    const prisma = {
      form_engine_project: {
        findFirst: vi.fn().mockResolvedValue({ id: 'proj-1' }),
      },
    };
    const id = await resolveSingletonProjectId(prisma as never);
    expect(id).toBe('proj-1');
  });

  it('returns null when no row exists', async () => {
    const prisma = {
      form_engine_project: { findFirst: vi.fn().mockResolvedValue(null) },
    };
    expect(await resolveSingletonProjectId(prisma as never)).toBeNull();
  });
});

// ─── findProject ─────────────────────────────────────────────────────────────

describe('findProject', () => {
  it('returns a mapped DTO when a row exists', async () => {
    const dto = await findProject(makePrisma() as never);
    expect(dto?.id).toBe('proj-1');
  });

  it('returns null when no row', async () => {
    const prisma = makePrisma({ findFirst: vi.fn().mockResolvedValue(null) });
    expect(await findProject(prisma as never)).toBeNull();
  });
});

// ─── findProjectById ─────────────────────────────────────────────────────────

describe('findProjectById', () => {
  it('delegates to findUnique and maps', async () => {
    const dto = await findProjectById(makePrisma() as never, 'proj-1');
    expect(dto?.name).toBe('Test Project');
  });
});

// ─── createProject ───────────────────────────────────────────────────────────

describe('createProject', () => {
  it('calls create with the supplied data', async () => {
    const prisma = makePrisma();
    await createProject(prisma as never, { id: 'proj-1', name: 'Test Project' });
    expect(prisma.form_engine_project.create).toHaveBeenCalledOnce();
    const call = (prisma.form_engine_project.create as ReturnType<typeof vi.fn>).mock.calls[0];
    const arg = call?.[0] as { data: Record<string, unknown> } | undefined;
    expect(arg?.data.name).toBe('Test Project');
    expect(arg?.data.languages).toEqual(['en']); // default
  });
});

// ─── updateProject ───────────────────────────────────────────────────────────

describe('updateProject', () => {
  it('merges update payload', async () => {
    const prisma = makePrisma();
    const dto = await updateProject(prisma as never, 'proj-1', { name: 'New Name' });
    expect(prisma.form_engine_project.update).toHaveBeenCalled();
    expect(dto.name).toBe('New Name');
  });
});

// ─── setActiveComponent ───────────────────────────────────────────────────────

describe('setActiveComponent', () => {
  it('sets activeComponentId', async () => {
    const row = { ...projectRow, activeComponentId: 'cmp-1' };
    const prisma = {
      form_engine_project: {
        update: vi.fn().mockResolvedValue(row),
      },
    };
    const dto = await setActiveComponent(prisma as never, 'proj-1', 'cmp-1');
    expect(dto.activeComponentId).toBe('cmp-1');
  });

  it('clears activeComponentId when passed null', async () => {
    const row = { ...projectRow, activeComponentId: null };
    const prisma = {
      form_engine_project: { update: vi.fn().mockResolvedValue(row) },
    };
    const dto = await setActiveComponent(prisma as never, 'proj-1', null);
    expect(dto.activeComponentId).toBeNull();
  });
});
