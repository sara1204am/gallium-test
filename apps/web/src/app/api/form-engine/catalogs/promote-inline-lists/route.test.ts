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

const enforce = vi.fn();
vi.mock('@/server/auth/acl', () => ({ enforce: (...a: unknown[]) => enforce(...a) }));

const promoteInlineListsService = vi.fn();
vi.mock('@/server/services/form-engine/authoring.service', () => ({
  promoteInlineListsService: (...a: unknown[]) => promoteInlineListsService(...a),
}));

async function callPost(): Promise<Response> {
  const { POST } = await import('./route');
  return POST(new NextRequest('http://localhost/api/form-engine/catalogs/promote-inline-lists', { method: 'POST' }), { params: Promise.resolve({}) });
}

describe('POST /api/form-engine/catalogs/promote-inline-lists', () => {
  beforeEach(() => {
    enforce.mockReset().mockResolvedValue(true);
    promoteInlineListsService.mockReset();
  });

  it('returns the no-op result flagged notImplemented (200)', async () => {
    promoteInlineListsService.mockResolvedValue({ promoted: 0 });
    const res = await callPost();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, notImplemented: true, promoted: 0 });
  });

  it('returns 403 when Casbin denies authoring', async () => {
    enforce.mockResolvedValueOnce(false);
    expect((await callPost()).status).toBe(403);
    expect(promoteInlineListsService).not.toHaveBeenCalled();
  });
});
