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

const enqueueAnalyze = vi.fn();
vi.mock('@/server/services/form-engine/ingest.service', () => ({
  enqueueAnalyze: (...a: unknown[]) => enqueueAnalyze(...a),
}));

async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest('http://localhost/api/form-engine/ai/analyze', {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req, { params: Promise.resolve({}) });
}

describe('POST /api/form-engine/ai/analyze', () => {
  beforeEach(() => {
    gateFeAi.mockReset().mockResolvedValue(undefined);
    enqueueAnalyze.mockReset();
  });

  it('enqueues the analyze job and returns 202', async () => {
    enqueueAnalyze.mockResolvedValue({ jobId: 'job-9' });
    const res = await callPost({ workbenchFormId: 'wf-9' });
    expect(res.status).toBe(202);
    expect(await res.json()).toEqual({ jobId: 'job-9' });
    expect(enqueueAnalyze).toHaveBeenCalledWith(mockCtx, 'wf-9');
  });

  it('rejects a missing workbenchFormId with 400', async () => {
    const res = await callPost({});
    expect(res.status).toBe(400);
    expect(enqueueAnalyze).not.toHaveBeenCalled();
  });

  it('maps a service ConflictError (already analyzing) to 409', async () => {
    const { ConflictError } = await import('@/server/http/errors');
    enqueueAnalyze.mockRejectedValueOnce(new ConflictError('already_analyzing'));
    expect((await callPost({ workbenchFormId: 'wf-9' })).status).toBe(409);
  });
});
