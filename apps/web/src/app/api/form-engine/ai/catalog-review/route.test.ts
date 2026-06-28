import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mockLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() };
const mockCtx = { requestId: 'test-request-id', ip: '127.0.0.1', prisma: {}, redis: {}, logger: mockLogger };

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

const gateFeAi = vi.fn();
vi.mock('../_helpers/fe-ai-gate', () => ({ gateFeAi: (...a: unknown[]) => gateFeAi(...a) }));

const catalogReviewForId = vi.fn();
vi.mock('@/server/services/form-engine/ai.service', () => ({
  catalogReviewForId: (...a: unknown[]) => catalogReviewForId(...a),
}));

async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest('http://localhost/api/form-engine/ai/catalog-review', {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req, { params: Promise.resolve({}) });
}

describe('POST /api/form-engine/ai/catalog-review', () => {
  beforeEach(() => {
    gateFeAi.mockReset().mockResolvedValue(undefined);
    catalogReviewForId.mockReset();
  });

  it('reviews the catalog and returns 200', async () => {
    catalogReviewForId.mockResolvedValue({ editable: true, duplicates: [] });
    const res = await callPost({ catalogId: 'cat-1' });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ editable: true, duplicates: [] });
    expect(catalogReviewForId).toHaveBeenCalledWith(mockCtx, 'cat-1');
  });

  it('rejects a missing catalogId with 400', async () => {
    const res = await callPost({});
    expect(res.status).toBe(400);
    expect(catalogReviewForId).not.toHaveBeenCalled();
  });

  it('maps a gate ForbiddenError to 403', async () => {
    const { ForbiddenError } = await import('@/server/http/errors');
    gateFeAi.mockRejectedValueOnce(new ForbiddenError('ai_feature_disabled'));
    expect((await callPost({ catalogId: 'cat-1' })).status).toBe(403);
  });
});
