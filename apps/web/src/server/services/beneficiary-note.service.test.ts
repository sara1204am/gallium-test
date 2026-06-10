import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as acl from '../auth/acl';

vi.mock('../auth/acl', () => ({ enforce: vi.fn() }));
vi.mock('../repositories/office.repository', () => ({
  getOfficeIdsWithDescendants: vi.fn((_p: unknown, ids: string[]) => Promise.resolve(ids)),
}));
vi.mock('../repositories/beneficiary.repository', () => ({
  findBeneficiaryById: vi.fn(),
}));
vi.mock('../repositories/beneficiary-note.repository', () => ({
  listNotes: vi.fn(),
  findNoteById: vi.fn(),
  maxZIndex: vi.fn(),
  createNote: vi.fn(),
  updateNote: vi.fn(),
  softDeleteNote: vi.fn(),
}));

import { findBeneficiaryById } from '../repositories/beneficiary.repository';
import * as noteRepo from '../repositories/beneficiary-note.repository';
import { createNoteService, listNotesService } from './beneficiary-note.service';
import { NotFoundError } from '../http/errors';

const ctx = {
  requestId: 'test', ip: '127.0.0.1', prisma: {} as never, prismaReplica: null, redis: {} as never,
  qc: {} as never,
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } as never,
  user: { id: 'u1', email: 'e@e.com', roles: ['editor'], officeIds: ['o1'] },
};

const noteRow = {
  id: 'n1', beneficiaryId: 'b1', body: 'hi', color: 'yellow', x: 40, y: 40, w: 230, h: 165,
  zIndex: 3, createdBy: 'u1', createdAt: new Date('2026-06-10T10:00:00Z'),
  updatedAt: new Date('2026-06-10T10:00:00Z'),
  author: { id: 'u1', firstName: 'Ana', lastName: 'Ruiz' },
};

beforeEach(() => {
  vi.clearAllMocks();
  // not admin → office scope = user's offices
  vi.mocked(acl.enforce).mockResolvedValue(true);
});

describe('beneficiary-note.service', () => {
  it('lists and maps notes for an accessible beneficiary', async () => {
    vi.mocked(findBeneficiaryById).mockResolvedValue({ id: 'b1', officeId: 'o1' } as never);
    vi.mocked(noteRepo.listNotes).mockResolvedValue([noteRow] as never);

    const out = await listNotesService(ctx as never, 'b1');
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ id: 'n1', author: 'Ana Ruiz', createdBy: 'u1' });
    expect(out[0]?.createdAt).toBe('2026-06-10T10:00:00.000Z');
  });

  it('404s a cross-tenant beneficiary id', async () => {
    vi.mocked(findBeneficiaryById).mockResolvedValue(null);
    await expect(listNotesService(ctx as never, 'bX')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('assigns the next zIndex on create', async () => {
    vi.mocked(findBeneficiaryById).mockResolvedValue({ id: 'b1', officeId: 'o1' } as never);
    vi.mocked(noteRepo.maxZIndex).mockResolvedValue(7);
    vi.mocked(noteRepo.createNote).mockResolvedValue({ ...noteRow, zIndex: 8 } as never);

    await createNoteService(ctx as never, 'b1', { body: 'x', color: 'blue', x: 10, y: 20, w: 230, h: 165 });
    expect(noteRepo.createNote).toHaveBeenCalledWith(
      ctx.prisma,
      expect.objectContaining({ beneficiaryId: 'b1', zIndex: 8, createdBy: 'u1' }),
    );
  });
});
