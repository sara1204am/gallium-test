// ai-ask-document cross-library RAG tests. ACL, embeddings, and the LLM client
// are mocked; the Prisma client is a fake whose $queryRaw returns canned chunk
// rows. Covers authorization, the no-results short-circuit, the answered path
// (with office filter + spend logging), and best-effort log failure.
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as acl from '../auth/acl';
import * as embedding from '../ai/embedding';

vi.mock('../auth/acl', () => ({ enforce: vi.fn() }));
vi.mock('../ai/embedding', () => ({ embed: vi.fn(), fmtVector: vi.fn(() => '[0,1]') }));
const completeMock = vi.fn();
vi.mock('../ai/client', () => ({ llm: () => ({ complete: completeMock }) }));

import { askDocument } from './ai-ask-document.service';
import { ForbiddenError } from '../http/errors';

const logCreate = vi.fn().mockResolvedValue({});
const ctx = {
  prisma: { $queryRaw: vi.fn(), ai_prompt_log: { create: logCreate } },
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
  user: { id: 'u1', email: 'a@b.com', roles: ['admin'], officeIds: ['o1'] },
};

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(embedding.embed).mockResolvedValue([0, 1]);
});

const input = { question: 'What is X?', topK: 5 };

describe('askDocument', () => {
  it('throws ForbiddenError when read is denied', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(askDocument(ctx as never, ['viewer'], input)).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('returns a no-content answer when no chunks match', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    (ctx.prisma.$queryRaw as ReturnType<typeof vi.fn>).mockResolvedValue([]);
    const res = await askDocument(ctx as never, ['admin'], input);
    expect(res).toEqual({ answer: expect.stringMatching(/No indexed content/), citations: [], model: 'none' });
    expect(completeMock).not.toHaveBeenCalled();
  });

  it('answers, maps citations, and logs spend on the happy path', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    (ctx.prisma.$queryRaw as ReturnType<typeof vi.fn>).mockResolvedValue([
      { library_id: 'l1', library_name: 'Handbook', content: 'the answer is 42', score: 0.9, chunk_index: 2 },
    ]);
    completeMock.mockResolvedValue({
      text: 'It is 42 [1].',
      model: 'test-model',
      usage: { inputTokens: 11, outputTokens: 7 },
    });
    const res = await askDocument(ctx as never, ['admin'], input);
    expect(res.answer).toBe('It is 42 [1].');
    expect(res.model).toBe('test-model');
    expect(res.citations).toEqual([
      { libraryId: 'l1', libraryName: 'Handbook', chunkIndex: 2, excerpt: 'the answer is 42', score: 0.9 },
    ]);
    expect(logCreate).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ feature: 'ask-document', status: 'ok', inputTokens: 11 }) }),
    );
  });

  it('uses the office-scoped query when officeId is provided', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    const queryRaw = ctx.prisma.$queryRaw as ReturnType<typeof vi.fn>;
    queryRaw.mockResolvedValue([]);
    await askDocument(ctx as never, ['admin'], { ...input, officeId: 'o-scope' });
    // The office-scoped branch interpolates officeId into the tagged-template values.
    const values = queryRaw.mock.calls[0]?.[0]?.values ?? [];
    expect(values).toContain('o-scope');
  });

  it('does not throw when the spend-log write fails', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(true);
    (ctx.prisma.$queryRaw as ReturnType<typeof vi.fn>).mockResolvedValue([
      { library_id: 'l1', library_name: 'H', content: 'c', score: 1, chunk_index: 0 },
    ]);
    completeMock.mockResolvedValue({ text: 'ok', model: 'm' });
    logCreate.mockRejectedValueOnce(new Error('log down'));
    await expect(askDocument(ctx as never, ['admin'], input)).resolves.toMatchObject({ answer: 'ok' });
  });
});
