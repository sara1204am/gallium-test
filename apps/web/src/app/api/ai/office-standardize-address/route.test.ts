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

const checkAiUserRate = vi.fn();
vi.mock('@/server/auth/rate-limit', () => ({
  checkAiUserRate: (...a: unknown[]) => checkAiUserRate(...a),
}));

const officeStandardizeAddress = vi.fn();
vi.mock('@/server/services/office-ai.service', () => ({
  officeStandardizeAddress: (...a: unknown[]) => officeStandardizeAddress(...a),
}));

async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest('http://localhost/api/ai/office-standardize-address', {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req, { params: Promise.resolve({}) });
}

describe('POST /api/ai/office-standardize-address', () => {
  beforeEach(() => {
    checkAiUserRate.mockReset().mockResolvedValue(undefined);
    officeStandardizeAddress.mockReset();
  });

  it('returns the standardized address (200)', async () => {
    officeStandardizeAddress.mockResolvedValue({ formatted: '1 Main St' });
    const res = await callPost({ address: '1 main st' });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ formatted: '1 Main St' });
    expect(officeStandardizeAddress).toHaveBeenCalledWith(mockCtx, ['admin'], { address: '1 main st' });
  });

  it('rejects an empty address with 400', async () => {
    const res = await callPost({ address: '' });
    expect(res.status).toBe(400);
    expect(officeStandardizeAddress).not.toHaveBeenCalled();
  });

  it('maps a service error to 500', async () => {
    officeStandardizeAddress.mockRejectedValue(new Error('boom'));
    const res = await callPost({ address: 'x' });
    expect(res.status).toBe(500);
  });
});
