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

const getMultipartStatus = vi.fn();
vi.mock('@/server/services/library.service', () => ({
  getMultipartStatus: (...a: unknown[]) => getMultipartStatus(...a),
}));

const SESSION_ID = '11111111-1111-1111-1111-111111111111';
const params = Promise.resolve({ id: SESSION_ID });

async function callGet(): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest(`http://localhost/api/library/upload/multipart/${SESSION_ID}`), { params });
}

describe('GET /api/library/upload/multipart/[id]', () => {
  beforeEach(() => {
    getMultipartStatus.mockReset();
  });

  it('returns the resume state (200)', async () => {
    getMultipartStatus.mockResolvedValue({ status: 'active', uploadedParts: [1, 2], totalParts: 3 });
    const res = await callGet();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: 'active', uploadedParts: [1, 2], totalParts: 3 });
    expect(getMultipartStatus).toHaveBeenCalledWith(mockCtx, ['admin'], SESSION_ID);
  });

  it('maps a service NotFoundError to 404', async () => {
    const { NotFoundError } = await import('@/server/http/errors');
    getMultipartStatus.mockRejectedValueOnce(new NotFoundError('session_not_found'));
    expect((await callGet()).status).toBe(404);
  });

  it('maps a service ForbiddenError to 403', async () => {
    const { ForbiddenError } = await import('@/server/http/errors');
    getMultipartStatus.mockRejectedValueOnce(new ForbiddenError('session_forbidden'));
    expect((await callGet()).status).toBe(403);
  });
});
