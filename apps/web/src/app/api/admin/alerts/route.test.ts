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

const enforce = vi.fn();
vi.mock('@/server/auth/acl', () => ({ enforce: (...a: unknown[]) => enforce(...a) }));

const listAlertsService = vi.fn();
const createAlertService = vi.fn();
vi.mock('@/server/services/alert.service', () => ({
  listAlertsService: (...a: unknown[]) => listAlertsService(...a),
  createAlertService: (...a: unknown[]) => createAlertService(...a),
}));

async function callGet(qs = ''): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest(`http://localhost/api/admin/alerts${qs}`), { params: Promise.resolve({}) });
}
async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest('http://localhost/api/admin/alerts', {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req, { params: Promise.resolve({}) });
}

const goodBody = {
  title: 'T', content: 'C', recipients: [{ type: 'all' }],
};

describe('GET/POST /api/admin/alerts', () => {
  beforeEach(() => {
    enforce.mockReset().mockResolvedValue(true);
    listAlertsService.mockReset();
    createAlertService.mockReset();
  });

  it('GET lists alerts (200)', async () => {
    listAlertsService.mockResolvedValue({ rows: [], nextCursor: null });
    const res = await callGet('?limit=10');
    expect(res.status).toBe(200);
    expect(listAlertsService).toHaveBeenCalled();
  });

  it('GET rejects a bad query with 400', async () => {
    const res = await callGet('?limit=9999');
    expect(res.status).toBe(400);
    expect(listAlertsService).not.toHaveBeenCalled();
  });

  it('GET returns 403 when ACL denies read', async () => {
    enforce.mockResolvedValue(false);
    expect((await callGet()).status).toBe(403);
  });

  it('POST creates an alert (201) with the creator id', async () => {
    createAlertService.mockResolvedValue({ id: 'a1' });
    const res = await callPost(goodBody);
    expect(res.status).toBe(201);
    expect(createAlertService).toHaveBeenCalledWith(mockCtx, expect.any(Object), 'user-1');
  });

  it('POST rejects a body with no recipients with 400', async () => {
    const res = await callPost({ title: 'T', content: 'C', recipients: [] });
    expect(res.status).toBe(400);
    expect(createAlertService).not.toHaveBeenCalled();
  });

  it('POST maps a thrown ConflictError to 409', async () => {
    const { ConflictError } = await import('@/server/http/errors');
    createAlertService.mockRejectedValue(new ConflictError('dup'));
    expect((await callPost(goodBody)).status).toBe(409);
  });
});
