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
  // biome-ignore lint/suspicious/noExplicitAny: test harness passthrough.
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

const resolveSystemViewService = vi.fn();
vi.mock('@/server/services/system-browser-view.service', () => ({
  resolveSystemViewService: (...a: unknown[]) => resolveSystemViewService(...a),
}));

function callGet(qs: string): Promise<Response> {
  return import('./route').then(({ GET }) =>
    GET(new NextRequest(`http://localhost/api/system-browser-views${qs}`), { params: Promise.resolve({}) }),
  );
}

describe('GET /api/system-browser-views', () => {
  beforeEach(() => resolveSystemViewService.mockReset());

  it('resolves the view for module+role (200)', async () => {
    resolveSystemViewService.mockResolvedValue({ id: 'v1' });
    const res = await callGet('?moduleId=beneficiaries&role=admin');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ id: 'v1' });
    expect(resolveSystemViewService).toHaveBeenCalledWith(mockCtx, 'beneficiaries', 'admin');
  });

  it('passes null role when role is absent', async () => {
    resolveSystemViewService.mockResolvedValue(null);
    const res = await callGet('?moduleId=beneficiaries');
    expect(res.status).toBe(200);
    expect(resolveSystemViewService).toHaveBeenCalledWith(mockCtx, 'beneficiaries', null);
  });

  it('400 when moduleId is missing', async () => {
    const res = await callGet('');
    expect(res.status).toBe(400);
    expect(resolveSystemViewService).not.toHaveBeenCalled();
  });
});
