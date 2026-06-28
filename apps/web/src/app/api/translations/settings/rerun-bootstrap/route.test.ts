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

const runBootstrap = vi.fn();
vi.mock('@/server/services/translations/bootstrap.service', () => ({
  runBootstrap: (...a: unknown[]) => runBootstrap(...a),
}));

const announceCatalogChange = vi.fn();
vi.mock('@/server/services/translations/versions.service', () => ({
  announceCatalogChange: (...a: unknown[]) => announceCatalogChange(...a),
}));

async function callPost(): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest('http://localhost/api/translations/settings/rerun-bootstrap', { method: 'POST' });
  return POST(req, { params: Promise.resolve({}) });
}

describe('POST /api/translations/settings/rerun-bootstrap', () => {
  beforeEach(() => {
    runBootstrap.mockReset();
    announceCatalogChange.mockReset().mockResolvedValue(undefined);
  });

  it('resets, re-imports, announces and returns the result (200)', async () => {
    runBootstrap.mockResolvedValue({ versionId: 'v1', keys: 10 });
    const res = await callPost();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ versionId: 'v1', keys: 10 });
    expect(runBootstrap).toHaveBeenCalledWith(mockCtx.prisma, { reset: true, userId: 'system' });
    expect(announceCatalogChange).toHaveBeenCalledWith(mockCtx, 'v1');
  });

  it('returns 500 with the failure message when bootstrap throws', async () => {
    runBootstrap.mockRejectedValue(new Error('reset_failed'));
    const res = await callPost();
    expect(res.status).toBe(500);
    expect(announceCatalogChange).not.toHaveBeenCalled();
  });
});
