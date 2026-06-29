import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import type { RequestContext } from '@/server/http/context';

const mockLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() };
const mockCtx = { requestId: 'test-request-id', ip: '127.0.0.1', prisma: {}, redis: {}, logger: mockLogger } as unknown as RequestContext;

vi.mock('@/server/http/context', () => ({
  buildContext: vi.fn(() => mockCtx),
  extractIp: vi.fn(() => '127.0.0.1'),
}));

const claims = { sub: 'user-1', email: 'staff@example.com', roles: ['admin'], officeIds: ['office-1'] };
vi.mock('@/server/http/with-auth', () => {
  // biome-ignore lint/suspicious/noExplicitAny: test harness passthrough.
  const withAuth = (handler: any) => async (req: any, routeCtx?: any) => {
    const { fromHttpError } = await import('@/server/http/response');
    const { HttpError, ValidationError } = await import('@/server/http/errors');
    const { ZodError } = await import('zod');
    try {
      const params = routeCtx?.params ? await routeCtx.params : {};
      return await handler({ req, ctx: mockCtx, claims, params });
    } catch (e) {
      if (e instanceof ZodError) return fromHttpError(new ValidationError(e.flatten()));
      if (e instanceof HttpError) return fromHttpError(e);
      return Response.json({ error: { code: 'internal' } }, { status: 500 });
    }
  };
  return { withAuth };
});

const checkAiUserRate = vi.fn();
vi.mock('@/server/auth/rate-limit', () => ({
  checkAiUserRate: (...a: unknown[]) => checkAiUserRate(...a),
}));

const askLibraryItem = vi.fn();
vi.mock('@/server/services/library-ask.service', () => ({
  askLibraryItem: (...a: unknown[]) => askLibraryItem(...a),
}));

const ID = 'lib-1';
const params = Promise.resolve({ id: ID });

async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest(`http://localhost/api/library/${ID}/ask`, {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req, { params });
}

const goodBody = { messages: [{ role: 'user', content: 'What is this?' }] };

async function* streamOf(...chunks: string[]) {
  for (const c of chunks) yield c;
}

describe('POST /api/library/[id]/ask', () => {
  beforeEach(() => {
    checkAiUserRate.mockReset().mockResolvedValue(undefined);
    askLibraryItem.mockReset();
  });

  it('streams an SSE response (200) when content is found', async () => {
    askLibraryItem.mockResolvedValue({
      citations: [{ chunkIndex: 0, excerpt: 'hi', score: 0.9 }],
      stream: streamOf('Hello', ' world'),
    });
    const res = await callPost(goodBody);
    expect(res.status).toBe(200);
    expect(res.headers.get('Content-Type')).toBe('text/event-stream');
    const text = await res.text();
    expect(text).toContain('event: citations');
    expect(text).toContain('event: chunk');
    expect(text).toContain('event: done');
    expect(askLibraryItem).toHaveBeenCalledWith(mockCtx, claims.roles, ID, expect.objectContaining({ topK: 5 }));
  });

  it('returns a JSON error body (200) when the service reports no content', async () => {
    askLibraryItem.mockResolvedValue({ error: 'No indexed content found.', citations: [] });
    const res = await callPost(goodBody);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ error: 'No indexed content found.', citations: [] });
  });

  it('→ 400 on an invalid body (empty messages)', async () => {
    const res = await callPost({ messages: [] });
    expect(res.status).toBe(400);
    expect(askLibraryItem).not.toHaveBeenCalled();
  });

  it('→ 429 when the AI per-user rate limit trips (never asks)', async () => {
    const { RateLimitError } = await import('@/server/http/errors');
    checkAiUserRate.mockRejectedValue(new RateLimitError(60));
    expect((await callPost(goodBody)).status).toBe(429);
    expect(askLibraryItem).not.toHaveBeenCalled();
  });

  it('→ 502 when the service throws an upstream AI error', async () => {
    askLibraryItem.mockRejectedValue(new Error('openai timeout'));
    expect((await callPost(goodBody)).status).toBe(502);
  });
});
