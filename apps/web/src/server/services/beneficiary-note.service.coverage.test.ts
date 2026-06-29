// Gap coverage for beneficiary-note.service: the existing .test.ts only exercises
// list + create happy paths. This covers update/delete/bulk-position and the
// ForbiddenError gate.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as acl from '../auth/acl';
import * as benefRepo from '../repositories/beneficiary.repository';
import * as repo from '../repositories/beneficiary-note.repository';
import type { RequestContext } from '../http/context';
import { ForbiddenError, NotFoundError } from '../http/errors';

vi.mock('../auth/acl', () => ({ enforce: vi.fn() }));
vi.mock('../repositories/office.repository', () => ({
  getOfficeIdsWithDescendants: vi.fn((_p: unknown, ids: string[]) => Promise.resolve(ids)),
}));
vi.mock('../repositories/beneficiary.repository', () => ({ findBeneficiaryById: vi.fn() }));
vi.mock('../repositories/beneficiary-note.repository', () => ({
  listNotes: vi.fn(),
  findNoteById: vi.fn(),
  maxZIndex: vi.fn(),
  createNote: vi.fn(),
  updateNote: vi.fn(),
  softDeleteNote: vi.fn(),
}));

import {
  createNoteService,
  updateNoteService,
  deleteNoteService,
  bulkPositionService,
} from './beneficiary-note.service';

const noteRow = (over: Partial<repo.BeneficiaryNoteRow> = {}): repo.BeneficiaryNoteRow => ({
  id: 'n1',
  beneficiaryId: 'b1',
  body: 'hi',
  color: 'yellow',
  x: 10,
  y: 20,
  w: 230,
  h: 165,
  zIndex: 3,
  createdBy: 'u1',
  createdAt: new Date('2026-01-01T00:00:00Z'),
  updatedAt: new Date('2026-01-02T00:00:00Z'),
  author: { id: 'u1', firstName: 'Ana', lastName: 'Ruiz' },
  ...over,
});

const prismaUpdate = vi.fn();
const ctx = {
  prisma: {
    $transaction: vi.fn((ops: unknown[]) => Promise.resolve(ops)),
    beneficiary_note: { update: (...a: unknown[]) => prismaUpdate(...a) },
  },
  logger: { info: vi.fn(), warn: vi.fn() },
  user: { id: 'u1', roles: ['editor'], officeIds: ['o1'] },
} as unknown as RequestContext;

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(acl.enforce).mockResolvedValue(true);
  vi.mocked(benefRepo.findBeneficiaryById).mockResolvedValue({ id: 'b1', officeId: 'o1' } as never);
});

describe('beneficiary-note.service — access gate (gap)', () => {
  it('createNoteService throws ForbiddenError when write denied', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(
      createNoteService(ctx, 'b1', { body: 'x', color: 'yellow', x: 0, y: 0, w: 230, h: 165 }),
    ).rejects.toBeInstanceOf(ForbiddenError);
  });
});

describe('updateNoteService (gap)', () => {
  it('throws NotFoundError when the note belongs to another beneficiary', async () => {
    vi.mocked(repo.findNoteById).mockResolvedValue(noteRow({ beneficiaryId: 'other' }));
    await expect(updateNoteService(ctx, 'b1', 'n1', { body: 'z' })).rejects.toBeInstanceOf(NotFoundError);
  });

  it('resolves MAX+1 zIndex on bring-to-front intent', async () => {
    vi.mocked(repo.findNoteById).mockResolvedValue(noteRow());
    vi.mocked(repo.maxZIndex).mockResolvedValue(9);
    vi.mocked(repo.updateNote).mockResolvedValue(noteRow({ zIndex: 10 }));
    const out = await updateNoteService(ctx, 'b1', 'n1', { zIndex: 1 });
    expect(repo.updateNote).toHaveBeenCalledWith(ctx.prisma, 'n1', expect.objectContaining({ zIndex: 10 }));
    expect(out.zIndex).toBe(10);
  });

  it('skips the zIndex bump when not requested', async () => {
    vi.mocked(repo.findNoteById).mockResolvedValue(noteRow());
    vi.mocked(repo.updateNote).mockResolvedValue(noteRow());
    await updateNoteService(ctx, 'b1', 'n1', { body: 'z' });
    expect(repo.maxZIndex).not.toHaveBeenCalled();
    expect(vi.mocked(repo.updateNote).mock.calls[0]![2]).not.toHaveProperty('zIndex');
  });
});

describe('deleteNoteService (gap)', () => {
  it('soft-deletes after the ownership check', async () => {
    vi.mocked(repo.findNoteById).mockResolvedValue(noteRow());
    await deleteNoteService(ctx, 'b1', 'n1');
    expect(repo.softDeleteNote).toHaveBeenCalledWith(ctx.prisma, 'n1');
  });

  it('throws NotFoundError for a missing note', async () => {
    vi.mocked(repo.findNoteById).mockResolvedValue(null);
    await expect(deleteNoteService(ctx, 'b1', 'n1')).rejects.toBeInstanceOf(NotFoundError);
  });
});

describe('bulkPositionService (gap)', () => {
  it('returns [] and runs no transaction when no supplied ids are owned', async () => {
    vi.mocked(repo.listNotes).mockResolvedValue([noteRow({ id: 'owned' })]);
    const out = await bulkPositionService(ctx, 'b1', { notes: [{ id: 'foreign', x: 1, y: 2 }] });
    expect(out).toEqual([]);
    expect(ctx.prisma.$transaction).not.toHaveBeenCalled();
  });

  it('updates only owned notes and returns the refreshed list', async () => {
    vi.mocked(repo.listNotes)
      .mockResolvedValueOnce([noteRow({ id: 'n1' }), noteRow({ id: 'n2' })])
      .mockResolvedValueOnce([noteRow({ id: 'n1', x: 99 })]);
    const out = await bulkPositionService(ctx, 'b1', {
      notes: [
        { id: 'n1', x: 99, y: 5, w: 200 },
        { id: 'ghost', x: 0, y: 0 },
      ],
    });
    expect(ctx.prisma.$transaction).toHaveBeenCalledOnce();
    expect(prismaUpdate).toHaveBeenCalledTimes(1);
    expect(prismaUpdate).toHaveBeenCalledWith({ where: { id: 'n1' }, data: { x: 99, y: 5, w: 200 } });
    expect(out[0]!).toMatchObject({ id: 'n1', x: 99 });
  });
});
