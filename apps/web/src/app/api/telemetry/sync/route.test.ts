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

const consumeRateLimit = vi.fn();
vi.mock('@/server/http/rate-limit', () => ({
  consumeRateLimit: (...a: unknown[]) => consumeRateLimit(...a),
}));

const insertTelemetryEvents = vi.fn();
vi.mock('@/server/repositories/sync-telemetry.repository', () => ({
  insertTelemetryEvents: (...a: unknown[]) => insertTelemetryEvents(...a),
}));

function callPost(body: unknown): Promise<Response> {
  return import('./route').then(({ POST }) =>
    POST(new NextRequest('http://localhost/api/telemetry/sync', {
      method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
    }), { params: Promise.resolve({}) }),
  );
}

const goodBatch = [{ event: 'sync.flush', occurredAt: '2026-06-27T00:00:00.000Z' }];

describe('POST /api/telemetry/sync', () => {
  beforeEach(() => {
    consumeRateLimit.mockReset().mockResolvedValue(undefined);
    insertTelemetryEvents.mockReset();
  });

  it('inserts the batch and returns the count', async () => {
    insertTelemetryEvents.mockResolvedValue(1);
    const res = await callPost(goodBatch);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ inserted: 1 });
  });

  it('rejects an invalid event with 400 (never inserts)', async () => {
    const res = await callPost([{ event: '', occurredAt: 'nope' }]);
    expect(res.status).toBe(400);
    expect(insertTelemetryEvents).not.toHaveBeenCalled();
  });

  it('returns 429 when the rate limiter rejects', async () => {
    consumeRateLimit.mockRejectedValue(new Error('limited'));
    const res = await callPost(goodBatch);
    expect(res.status).toBe(429);
    expect(insertTelemetryEvents).not.toHaveBeenCalled();
  });
});
