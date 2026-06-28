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

const isCapabilityEnabled = vi.fn();
vi.mock('@/server/ai/capabilities', () => ({
  isCapabilityEnabled: (...a: unknown[]) => isCapabilityEnabled(...a),
}));

const summarize = vi.fn();
vi.mock('@/server/services/ai-databrowser.service', () => ({
  summarize: (...a: unknown[]) => summarize(...a),
}));

const validBody = {
  module: 'beneficiary',
  intent: 'overview of the cohort',
  totalCount: 12,
  breakdowns: [{ field: 'status', topValues: [{ value: 'active', count: 8 }] }],
};

async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest('http://localhost/api/ai/databrowser/summary', {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req, { params: Promise.resolve({}) });
}

describe('POST /api/ai/databrowser/summary', () => {
  beforeEach(() => {
    isCapabilityEnabled.mockReset().mockResolvedValue(true);
    summarize.mockReset();
  });

  it('returns the summary (200)', async () => {
    summarize.mockResolvedValue({ text: 'A cohort.' });
    const res = await callPost(validBody);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ text: 'A cohort.' });
    expect(summarize).toHaveBeenCalledWith(mockCtx, ['admin'], expect.objectContaining({ module: 'beneficiary' }));
  });

  it('returns 403 when the capability is disabled', async () => {
    isCapabilityEnabled.mockResolvedValue(false);
    const res = await callPost(validBody);
    expect(res.status).toBe(403);
    expect(summarize).not.toHaveBeenCalled();
  });

  it('rejects an invalid body with 400', async () => {
    const res = await callPost({ module: 'beneficiary' });
    expect(res.status).toBe(400);
    expect(summarize).not.toHaveBeenCalled();
  });
});
