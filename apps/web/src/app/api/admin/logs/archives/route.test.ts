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
    sub: 'user-1', email: 'staff@example.com', roles: ['super_admin'], officeIds: ['office-1'],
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

const listDeletionArchivesService = vi.fn();
vi.mock('@/server/services/log-purge.service', () => ({
  listDeletionArchivesService: (...a: unknown[]) => listDeletionArchivesService(...a),
}));

async function callGet(qs = ''): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest(`http://localhost/api/admin/logs/archives${qs}`), { params: Promise.resolve({}) });
}

describe('GET /api/admin/logs/archives', () => {
  beforeEach(() => listDeletionArchivesService.mockReset());

  it('lists archives (200) scoped to the chosen model', async () => {
    listDeletionArchivesService.mockResolvedValue([{ id: 'a1' }]);
    const res = await callGet('?model=system_log');
    expect(res.status).toBe(200);
    expect(listDeletionArchivesService).toHaveBeenCalledWith(mockCtx, { model: 'system_log' });
  });

  it('lists all archives (200) when no model is given', async () => {
    listDeletionArchivesService.mockResolvedValue([]);
    const res = await callGet();
    expect(res.status).toBe(200);
    expect(listDeletionArchivesService).toHaveBeenCalledWith(mockCtx, { model: undefined });
  });

  it('rejects an unknown model enum with 400 (never calls the service)', async () => {
    const res = await callGet('?model=not_a_table');
    expect(res.status).toBe(400);
    expect(listDeletionArchivesService).not.toHaveBeenCalled();
  });

  it('maps a thrown HttpError from the service', async () => {
    const { ForbiddenError } = await import('@/server/http/errors');
    listDeletionArchivesService.mockRejectedValueOnce(new ForbiddenError('forbidden'));
    expect((await callGet()).status).toBe(403);
  });
});
