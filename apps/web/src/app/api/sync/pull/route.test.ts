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

const pullBeneficiariesService = vi.fn();
vi.mock('@/server/services/sync.service', () => ({
  pullBeneficiariesService: (...a: unknown[]) => pullBeneficiariesService(...a),
}));

async function callGet(qs: string): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest(`http://localhost/api/sync/pull?${qs}`), { params: Promise.resolve({}) });
}

describe('GET /api/sync/pull', () => {
  beforeEach(() => {
    pullBeneficiariesService.mockReset();
  });

  it('returns the incremental page (200) scoped by office', async () => {
    const page = { rows: [{ id: 'ben-1' }], cursor: '2026-01-01T00:00:00.000Z' };
    pullBeneficiariesService.mockResolvedValue(page);
    const res = await callGet('entityType=beneficiary&since=2025-01-01T00:00:00.000Z&limit=50');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual(page);
    expect(pullBeneficiariesService).toHaveBeenCalledWith(mockCtx, {
      officeIds: ['office-1'],
      since: new Date('2025-01-01T00:00:00.000Z'),
      limit: 50,
    });
  });

  it('rejects an unsupported entityType with 400', async () => {
    const res = await callGet('entityType=dms');
    expect(res.status).toBe(400);
    expect(pullBeneficiariesService).not.toHaveBeenCalled();
  });

  it('maps a service error to 500', async () => {
    pullBeneficiariesService.mockRejectedValue(new Error('db down'));
    const res = await callGet('entityType=beneficiary');
    expect(res.status).toBe(500);
  });
});
