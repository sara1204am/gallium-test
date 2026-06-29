import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import type { RequestContext } from '@/server/http/context';

// ── harness mocks (mirrors app/api/**/route.test.ts) ──────────────────────────
const mockLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() };
const mockCtx = {
  requestId: 'test-request-id', ip: '127.0.0.1', prisma: {}, redis: {}, logger: mockLogger,
} as unknown as RequestContext;

vi.mock('@/server/http/context', () => ({
  buildContext: vi.fn(() => mockCtx),
  extractIp: vi.fn(() => '127.0.0.1'),
}));

vi.mock('@/server/http/with-auth', () => {
  const requireAuth = vi.fn().mockResolvedValue({
    sub: 'user-1', email: 'staff@example.com', roles: ['admin'], officeIds: ['office-1'],
  });
  // biome-ignore lint/suspicious/noExplicitAny: test harness passthrough mirroring the wrapper's generic signature.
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

const getBatch = vi.fn();
const applyBatch = vi.fn();
vi.mock('@/server/services/translations/ai/bulk-review-store', () => ({
  getBatch: (...a: unknown[]) => getBatch(...a),
  applyBatch: (...a: unknown[]) => applyBatch(...a),
}));

const ID = 'batch-1';
const params = Promise.resolve({ id: ID });

async function callGet(kind = 'bulk-review'): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest(`http://localhost/api/translations/ai/batches/${ID}?kind=${kind}`), { params });
}
async function callPost(body: unknown, kind = 'bulk-review'): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest(`http://localhost/api/translations/ai/batches/${ID}?kind=${kind}`, {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req, { params });
}

describe('GET/POST /api/translations/ai/batches/[id]', () => {
  beforeEach(() => {
    getBatch.mockReset();
    applyBatch.mockReset();
  });

  it('GET returns the staged batch (200)', async () => {
    getBatch.mockResolvedValue({ id: ID, results: [] });
    const res = await callGet();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ id: ID, results: [] });
    expect(getBatch).toHaveBeenCalledWith(mockCtx.redis, ID);
  });

  it('GET returns 400 for an unsupported kind', async () => {
    const res = await callGet('something-else');
    expect(res.status).toBe(400);
    expect(getBatch).not.toHaveBeenCalled();
  });

  it('GET returns 404 when the batch is gone', async () => {
    getBatch.mockResolvedValue(null);
    expect((await callGet()).status).toBe(404);
  });

  it('POST applies approved ids and returns 200', async () => {
    applyBatch.mockResolvedValue({ applied: 2 });
    const res = await callPost({ approvedIds: ['a', 'b'] });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ applied: 2 });
    expect(applyBatch).toHaveBeenCalledWith(mockCtx, ID, ['a', 'b']);
  });

  it('POST rejects an invalid body with 400', async () => {
    const res = await callPost({ approvedIds: [] });
    expect(res.status).toBe(400);
    expect(applyBatch).not.toHaveBeenCalled();
  });

  it('POST returns 400 for an unsupported kind', async () => {
    const res = await callPost({ approvedIds: ['a'] }, 'nope');
    expect(res.status).toBe(400);
    expect(applyBatch).not.toHaveBeenCalled();
  });
});
