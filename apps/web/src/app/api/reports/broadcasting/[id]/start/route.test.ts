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

const requireBroadcast = vi.fn();
vi.mock('@/server/services/report-acl.service', () => ({
  requireBroadcast: (...a: unknown[]) => requireBroadcast(...a),
}));

const consumeRateLimit = vi.fn();
vi.mock('@/server/http/rate-limit', () => ({
  consumeRateLimit: (...a: unknown[]) => consumeRateLimit(...a),
}));

vi.mock('@/server/redis', () => ({ redis: {} }));
vi.mock('@/server/reports/locale-messages', () => ({ safeGetMessages: vi.fn(async () => ({})) }));

const startBroadcastRun = vi.fn();
vi.mock('@/server/services/report-broadcasting.service', () => ({
  startBroadcastRun: (...a: unknown[]) => startBroadcastRun(...a),
}));

const ID = 'bc-1';
const params = Promise.resolve({ id: ID });
async function callPost(): Promise<Response> {
  const { POST } = await import('./route');
  return POST(new NextRequest(`http://localhost/api/reports/broadcasting/${ID}/start`, { method: 'POST' }), { params });
}

describe('POST /api/reports/broadcasting/[id]/start', () => {
  beforeEach(() => {
    requireBroadcast.mockReset().mockResolvedValue(undefined);
    consumeRateLimit.mockReset().mockResolvedValue(undefined);
    startBroadcastRun.mockReset().mockResolvedValue(undefined);
  });

  it('starts the broadcast run (200)', async () => {
    const res = await callPost();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, broadcastId: ID });
    expect(startBroadcastRun).toHaveBeenCalledWith(ID, {});
  });

  it('maps a requireBroadcast ForbiddenError to 403', async () => {
    const { ForbiddenError } = await import('@/server/http/errors');
    requireBroadcast.mockRejectedValueOnce(new ForbiddenError('forbidden'));
    expect((await callPost()).status).toBe(403);
    expect(startBroadcastRun).not.toHaveBeenCalled();
  });

  it('short-circuits with 429 when rate-limited', async () => {
    const { RateLimitError } = await import('@/server/http/errors');
    consumeRateLimit.mockRejectedValueOnce(new RateLimitError(3600));
    expect((await callPost()).status).toBe(429);
    expect(startBroadcastRun).not.toHaveBeenCalled();
  });
});
