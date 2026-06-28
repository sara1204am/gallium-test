import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import type { RequestContext } from '@/server/http/context';

const mockLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() };
const mockCtx = { requestId: 'test-request-id', ip: '127.0.0.1', prisma: {}, redis: {}, logger: mockLogger } as unknown as RequestContext;

vi.mock('@/server/http/context', () => ({
  buildContext: vi.fn(() => mockCtx),
  extractIp: vi.fn(() => '127.0.0.1'),
}));

vi.mock('@/server/http/with-auth', () => {
  const requireAuth = vi.fn().mockResolvedValue({
    sub: 'user-1', email: 'staff@example.com', roles: ['admin'], officeIds: ['office-1'],
  });
  // biome-ignore lint/suspicious/noExplicitAny: test harness passthrough.
  const withAuth = (handler: any) => async (req: any, routeCtx?: any) => {
    const { fromHttpError } = await import('@/server/http/response');
    const { HttpError, ValidationError } = await import('@/server/http/errors');
    const { ZodError } = await import('zod');
    try {
      const claims = await requireAuth(req);
      const params = routeCtx?.params ? await routeCtx.params : {};
      return await handler({ req, ctx: mockCtx, claims, params });
    } catch (e) {
      if (e instanceof ZodError) return fromHttpError(new ValidationError(e.flatten()));
      if (e instanceof HttpError) return fromHttpError(e);
      return Response.json({ error: { code: 'internal' } }, { status: 500 });
    }
  };
  return { requireAuth, withAuth };
});

vi.mock('@/server/redis', () => ({ redis: {} }));
const consumeRateLimit = vi.fn();
vi.mock('@/server/http/rate-limit', () => ({ consumeRateLimit: (...a: unknown[]) => consumeRateLimit(...a) }));

const listBroadcasts = vi.fn();
const createBroadcast = vi.fn();
vi.mock('@/server/services/report-broadcasting.service', () => ({
  listBroadcasts: (...a: unknown[]) => listBroadcasts(...a),
  createBroadcast: (...a: unknown[]) => createBroadcast(...a),
}));

const requireBroadcast = vi.fn();
vi.mock('@/server/services/report-acl.service', () => ({ requireBroadcast: (...a: unknown[]) => requireBroadcast(...a) }));

async function callGet(): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest('http://localhost/api/reports/broadcasting'), { params: Promise.resolve({}) });
}
async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest('http://localhost/api/reports/broadcasting', {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req, { params: Promise.resolve({}) });
}

const goodBody = {
  name: 'Q1 Mailout',
  templateId: 'tpl-1',
  delivery: { channel: 'email' as const },
  recipients: [{ externalId: 'r1', name: 'Ada', email: 'ada@example.com' }],
};

describe('GET/POST /api/reports/broadcasting', () => {
  beforeEach(() => {
    consumeRateLimit.mockReset().mockResolvedValue(undefined);
    listBroadcasts.mockReset().mockResolvedValue([{ id: 'b1' }]);
    createBroadcast.mockReset().mockResolvedValue({ id: 'b9' });
    requireBroadcast.mockReset().mockResolvedValue(undefined);
  });

  it('GET lists broadcasts for the caller', async () => {
    const res = await callGet();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual([{ id: 'b1' }]);
    expect(listBroadcasts).toHaveBeenCalledWith('user-1');
  });

  it('POST creates a broadcast (201) with the parsed body', async () => {
    const res = await callPost(goodBody);
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ id: 'b9' });
    expect(requireBroadcast).toHaveBeenCalledWith({ userId: 'user-1', roles: ['admin'] });
    expect(createBroadcast).toHaveBeenCalledWith(mockCtx, 'user-1', expect.objectContaining({ name: 'Q1 Mailout' }));
  });

  it('POST rejects a body with neither recipients nor recipientSource (400)', async () => {
    const res = await callPost({ name: 'X', templateId: 't', delivery: { channel: 'email' } });
    expect(res.status).toBe(400);
    expect(createBroadcast).not.toHaveBeenCalled();
  });

  it('POST returns 403 when broadcast ACL denies', async () => {
    const { ForbiddenError } = await import('@/server/http/errors');
    requireBroadcast.mockRejectedValue(new ForbiddenError('broadcast_denied'));
    const res = await callPost(goodBody);
    expect(res.status).toBe(403);
    expect(createBroadcast).not.toHaveBeenCalled();
  });

  it('POST surfaces a rate-limit error as 429', async () => {
    const { RateLimitError } = await import('@/server/http/errors');
    consumeRateLimit.mockRejectedValue(new RateLimitError(3600));
    const res = await callPost(goodBody);
    expect(res.status).toBe(429);
    expect(createBroadcast).not.toHaveBeenCalled();
  });
});
