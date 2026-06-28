// library-ask RAG service tests. The LLM client, embeddings, ACL, and both
// repositories are mocked at the module boundary — no DB/network. Covers
// authorization, not-found, the no-chunks short-circuit, the happy stream path,
// and getRelatedItems (no-embedding + hit).
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as acl from '../auth/acl';
import * as libRepo from '../repositories/library.repository';
import * as chunkRepo from '../repositories/library-chunk.repository';
import * as embedding from '../ai/embedding';

vi.mock('../auth/acl', () => ({ enforce: vi.fn() }));
vi.mock('../db/read-client', () => ({ readPrisma: (ctx: { prisma: unknown }) => ctx.prisma }));
vi.mock('../ai/embedding', () => ({ embed: vi.fn(), fmtVector: vi.fn(() => '[0,1]') }));
const streamMock = vi.fn();
vi.mock('../ai/client', () => ({ llm: () => ({ stream: streamMock }) }));
vi.mock('../repositories/library.repository', () => ({ findItemById: vi.fn(), logAccess: vi.fn() }));
// office-scope's descendant expansion — passthrough (no descendants in fixtures).
vi.mock('../repositories/office.repository', () => ({
  getOfficeIdsWithDescendants: vi.fn((_p: unknown, ids: string[]) => Promise.resolve(ids)),
}));
vi.mock('../repositories/library-chunk.repository', () => ({
  findSimilarChunks: vi.fn(),
  findRelatedLibraryItems: vi.fn(),
}));

import { askLibraryItem, getRelatedItems } from './library-ask.service';
import { ForbiddenError, NotFoundError } from '../http/errors';

const ctx = {
  ip: '127.0.0.1',
  prisma: { $queryRaw: vi.fn() },
  prismaReplica: null,
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
};

const askInput = { messages: [{ role: 'user' as const, content: 'What is X?' }], topK: 5 };

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(embedding.embed).mockResolvedValue([0, 1]);
});

describe('askLibraryItem', () => {
  it('throws ForbiddenError when read is denied', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(askLibraryItem(ctx as never, ['viewer'], 'lib-1', askInput)).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('throws NotFoundError when the library item is missing', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(libRepo.findItemById).mockResolvedValue(null as never);
    await expect(askLibraryItem(ctx as never, ['admin'], 'lib-x', askInput)).rejects.toBeInstanceOf(NotFoundError);
  });

  it('returns a processing error when no chunks are indexed', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(libRepo.findItemById).mockResolvedValue({ name: 'Doc', officeId: 'o1' } as never);
    vi.mocked(chunkRepo.findSimilarChunks).mockResolvedValue([]);
    const res = await askLibraryItem(ctx as never, ['admin'], 'lib-1', askInput);
    expect(res.stream).toBeUndefined();
    expect(res.error).toMatch(/No indexed content/);
    expect(res.citations).toEqual([]);
    expect(streamMock).not.toHaveBeenCalled();
  });

  it('returns citations + a stream and logs access on the happy path', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(libRepo.findItemById).mockResolvedValue({ name: 'Doc', officeId: 'o1' } as never);
    vi.mocked(chunkRepo.findSimilarChunks).mockResolvedValue([
      { content: 'passage one', score: 0.9, chunkIndex: 0 },
    ]);
    vi.mocked(libRepo.logAccess).mockResolvedValue(undefined as never);
    const fakeStream = (async function* () { yield 'hi'; })();
    streamMock.mockReturnValue(fakeStream);
    const res = await askLibraryItem(ctx as never, ['admin'], 'lib-1', askInput);
    expect(res.stream).toBe(fakeStream);
    expect(res.citations).toEqual([{ chunkIndex: 0, excerpt: 'passage one', score: 0.9 }]);
    expect(libRepo.logAccess).toHaveBeenCalledWith(
      ctx.prisma,
      expect.objectContaining({ libraryId: 'lib-1', actionType: 'ai-ask' }),
    );
  });

  it('does not throw when access logging fails', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(libRepo.findItemById).mockResolvedValue({ name: 'Doc', officeId: 'o1' } as never);
    vi.mocked(chunkRepo.findSimilarChunks).mockResolvedValue([
      { content: 'p', score: 1, chunkIndex: 0 },
    ]);
    vi.mocked(libRepo.logAccess).mockRejectedValue(new Error('log down'));
    streamMock.mockReturnValue((async function* () {})());
    await expect(askLibraryItem(ctx as never, ['admin'], 'lib-1', askInput)).resolves.toBeTruthy();
  });
});

describe('getRelatedItems', () => {
  it('throws ForbiddenError when read is denied', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(getRelatedItems(ctx as never, ['viewer'], 'lib-1')).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('throws NotFoundError when the item is missing', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(libRepo.findItemById).mockResolvedValue(null as never);
    await expect(getRelatedItems(ctx as never, ['admin'], 'lib-x')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('returns [] when the item has no embedding', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(libRepo.findItemById).mockResolvedValue({ name: 'Doc', officeId: 'o1' } as never);
    (ctx.prisma.$queryRaw as ReturnType<typeof vi.fn>).mockResolvedValue([{ embedding: null }]);
    await expect(getRelatedItems(ctx as never, ['admin'], 'lib-1')).resolves.toEqual([]);
    expect(chunkRepo.findRelatedLibraryItems).not.toHaveBeenCalled();
  });

  it('delegates to the related-items repository when an embedding exists', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(libRepo.findItemById).mockResolvedValue({ name: 'Doc', officeId: 'o1' } as never);
    (ctx.prisma.$queryRaw as ReturnType<typeof vi.fn>).mockResolvedValue([{ embedding: '[0,1]' }]);
    vi.mocked(chunkRepo.findRelatedLibraryItems).mockResolvedValue([{ id: 'r1', name: 'Related', score: 0.8 }]);
    const res = await getRelatedItems(ctx as never, ['admin'], 'lib-1');
    expect(res).toEqual([{ id: 'r1', name: 'Related', score: 0.8 }]);
    expect(chunkRepo.findRelatedLibraryItems).toHaveBeenCalledWith(
      ctx.prisma,
      expect.objectContaining({ libraryId: 'lib-1', vectorStr: '[0,1]', officeId: 'o1' }),
    );
  });
});

// SEC-01 IDOR: the RAG Q&A and related-items paths must resolve the item inside
// the caller's office scope — a scoped (non-admin) user must not read an item
// belonging to another office. enforce(..., 'admin') is false for the scoped
// user, so resolveOfficeScope yields their office allowlist; the repo (mocked)
// returns null for the out-of-scope lookup, mirroring the DB office filter.
describe('library-ask — office-scope (SEC-01 IDOR)', () => {
  const scopedCtx = { ...ctx, user: { id: 'u2', roles: ['editor'], officeIds: ['officeA'] } };

  function scopedEnforce(): void {
    vi.mocked(acl.enforce).mockImplementation(
      (_roles: string[], _resource: string, action: string) => Promise.resolve(action !== 'admin'),
    );
  }

  it('askLibraryItem returns NotFound and passes the scope for an out-of-office item', async () => {
    scopedEnforce();
    vi.mocked(libRepo.findItemById).mockResolvedValue(null as never);
    await expect(askLibraryItem(scopedCtx as never, ['editor'], 'libB', askInput)).rejects.toBeInstanceOf(
      NotFoundError,
    );
    expect(libRepo.findItemById).toHaveBeenCalledWith(scopedCtx.prisma, 'libB', { officeIds: ['officeA'] });
  });

  it('getRelatedItems returns NotFound and passes the scope for an out-of-office item', async () => {
    scopedEnforce();
    vi.mocked(libRepo.findItemById).mockResolvedValue(null as never);
    await expect(getRelatedItems(scopedCtx as never, ['editor'], 'libB')).rejects.toBeInstanceOf(NotFoundError);
    expect(libRepo.findItemById).toHaveBeenCalledWith(scopedCtx.prisma, 'libB', { officeIds: ['officeA'] });
  });

  it('admin resolves to an undefined scope (no office filter)', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    vi.mocked(libRepo.findItemById).mockResolvedValue({ name: 'Doc', officeId: 'oB' } as never);
    vi.mocked(chunkRepo.findSimilarChunks).mockResolvedValue([]);
    await askLibraryItem(ctx as never, ['admin'], 'libB', askInput);
    expect(libRepo.findItemById).toHaveBeenCalledWith(ctx.prisma, 'libB', { officeIds: undefined });
  });
});
