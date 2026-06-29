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

const listServicesService = vi.fn();
const createServiceService = vi.fn();
vi.mock('@/server/services/service.service', () => ({
  listServicesService: (...a: unknown[]) => listServicesService(...a),
  createServiceService: (...a: unknown[]) => createServiceService(...a),
}));

async function callGet(qs = ''): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest(`http://localhost/api/admin/services${qs}`), { params: Promise.resolve({}) });
}
async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest('http://localhost/api/admin/services', {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req, { params: Promise.resolve({}) });
}

const goodBody = { code: 'SVC1', name: 'Counselling' };

describe('GET/POST /api/admin/services', () => {
  beforeEach(() => {
    listServicesService.mockReset();
    createServiceService.mockReset();
  });

  it('GET lists services (200)', async () => {
    listServicesService.mockResolvedValue({ rows: [] });
    const res = await callGet('?limit=10');
    expect(res.status).toBe(200);
    expect(listServicesService).toHaveBeenCalled();
  });

  it('GET rejects a bad limit with 400', async () => {
    const res = await callGet('?limit=0');
    expect(res.status).toBe(400);
    expect(listServicesService).not.toHaveBeenCalled();
  });

  it('POST creates a service (201)', async () => {
    createServiceService.mockResolvedValue({ id: 'svc-1' });
    const res = await callPost(goodBody);
    expect(res.status).toBe(201);
    expect(createServiceService).toHaveBeenCalledWith(mockCtx, expect.objectContaining(goodBody));
  });

  it('POST rejects an invalid code with 400', async () => {
    const res = await callPost({ ...goodBody, code: 'lower' });
    expect(res.status).toBe(400);
    expect(createServiceService).not.toHaveBeenCalled();
  });

  it('POST maps a thrown ConflictError to 409', async () => {
    const { ConflictError } = await import('@/server/http/errors');
    createServiceService.mockRejectedValue(new ConflictError('dup_code'));
    expect((await callPost(goodBody)).status).toBe(409);
  });
});
