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

const listDmsLogsService = vi.fn();
vi.mock('@/server/services/monitoring-log.service', () => ({
  listDmsLogsService: (...a: unknown[]) => listDmsLogsService(...a),
}));

async function callGet(qs = ''): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest(`http://localhost/api/admin/logs/dms${qs}`), { params: Promise.resolve({}) });
}

describe('GET /api/admin/logs/dms', () => {
  beforeEach(() => listDmsLogsService.mockReset());

  it('lists DMS logs (200) and forwards the parsed query', async () => {
    listDmsLogsService.mockResolvedValue({ rows: [], nextCursor: null });
    const res = await callGet('?limit=10&model=document');
    expect(res.status).toBe(200);
    expect(listDmsLogsService).toHaveBeenCalledWith(mockCtx, expect.objectContaining({ limit: 10, model: 'document' }));
  });

  it('rejects a bad limit with 400 (never calls the service)', async () => {
    const res = await callGet('?limit=0');
    expect(res.status).toBe(400);
    expect(listDmsLogsService).not.toHaveBeenCalled();
  });

  it('maps a thrown HttpError from the service', async () => {
    const { ForbiddenError } = await import('@/server/http/errors');
    listDmsLogsService.mockRejectedValueOnce(new ForbiddenError('forbidden'));
    expect((await callGet()).status).toBe(403);
  });
});
