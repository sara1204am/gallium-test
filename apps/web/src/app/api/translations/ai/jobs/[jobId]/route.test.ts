import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

// ── harness mocks (mirrors app/api/**/route.test.ts) ──────────────────────────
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
  return { requireAuth, withAuth, assertSyncV2: vi.fn(() => null) };
});

const getTranslationAiJob = vi.fn();
vi.mock('@/server/queues/translation-ai.queue', () => ({
  getTranslationAiJob: (...a: unknown[]) => getTranslationAiJob(...a),
}));

async function callGet(jobId: string): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest(`http://localhost/api/translations/ai/jobs/${jobId}`), {
    params: Promise.resolve({ jobId }),
  });
}

describe('GET /api/translations/ai/jobs/[jobId]', () => {
  beforeEach(() => {
    getTranslationAiJob.mockReset();
  });

  it('returns the job status + batchId + kind (200)', async () => {
    getTranslationAiJob.mockResolvedValue({
      id: 'job-1',
      progress: 42,
      data: { batchId: 'b1', kind: 'translate' },
      finishedOn: null,
      failedReason: null,
      getState: vi.fn().mockResolvedValue('active'),
    });
    const res = await callGet('job-1');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({
      jobId: 'job-1',
      state: 'active',
      progress: 42,
      kind: 'translate',
      batchId: 'b1',
      finishedOn: null,
      failedReason: null,
    });
  });

  it('returns 404 when the job is not found', async () => {
    getTranslationAiJob.mockResolvedValue(null);
    const res = await callGet('missing');
    expect(res.status).toBe(404);
  });
});
