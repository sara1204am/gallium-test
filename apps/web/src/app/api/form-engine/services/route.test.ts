import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mockLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() };
const mockCtx = { requestId: 'r', ip: '127.0.0.1', prisma: {}, redis: {}, user: { id: 'user-1' }, logger: mockLogger };

vi.mock('@/server/http/context', () => ({ buildContext: vi.fn(() => mockCtx), extractIp: vi.fn(() => '127.0.0.1') }));
vi.mock('@/server/http/with-auth', () => {
  const claims = { sub: 'user-1', email: 'staff@example.com', roles: ['admin'], officeIds: ['o1'] };
  // biome-ignore lint/suspicious/noExplicitAny: test passthrough.
  const withAuth = (handler: any) => async (req: any, routeCtx?: any) => {
    const { fromHttpError } = await import('@/server/http/response');
    const { HttpError, ValidationError } = await import('@/server/http/errors');
    const { ZodError } = await import('zod');
    try {
      const params = routeCtx?.params ? await routeCtx.params : {};
      return await handler({ req, ctx: mockCtx, claims, params });
    } catch (e) {
      if (e instanceof ZodError) return fromHttpError(new ValidationError(e.flatten()));
      if (e instanceof HttpError) return fromHttpError(e);
      return Response.json({ error: { code: 'internal' } }, { status: 500 });
    }
  };
  return { withAuth };
});

const enforce = vi.fn();
vi.mock('@/server/auth/acl', () => ({ enforce: (...a: unknown[]) => enforce(...a) }));

const listServices = vi.fn();
const createServiceService = vi.fn();
vi.mock('@/server/services/form-engine/authoring.service', () => ({
  listServices: (...a: unknown[]) => listServices(...a),
  createServiceService: (...a: unknown[]) => createServiceService(...a),
}));

async function callGet(qs = ''): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest(`http://localhost/api/form-engine/services${qs}`), { params: Promise.resolve({}) });
}
async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest('http://localhost/api/form-engine/services', {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req, { params: Promise.resolve({}) });
}

describe('GET/POST /api/form-engine/services', () => {
  beforeEach(() => {
    enforce.mockReset().mockResolvedValue(true);
    listServices.mockReset();
    createServiceService.mockReset();
  });

  it('GET lists services (200)', async () => {
    listServices.mockResolvedValue([{ id: 's1' }]);
    const res = await callGet('?componentId=c1');
    expect(res.status).toBe(200);
    expect(listServices).toHaveBeenCalledWith(mockCtx, 'c1');
  });

  it('POST creates a service (201)', async () => {
    createServiceService.mockResolvedValue({ id: 's2', name: 'Intake' });
    const res = await callPost({ name: 'Intake' });
    expect(res.status).toBe(201);
    expect(createServiceService).toHaveBeenCalled();
  });

  it('POST rejects an unknown field (.strict) with 400', async () => {
    const res = await callPost({ name: 'Intake', bogus: 1 });
    expect(res.status).toBe(400);
    expect(createServiceService).not.toHaveBeenCalled();
  });

  it('GET returns 403 when Casbin denies read', async () => {
    enforce.mockResolvedValue(false);
    expect((await callGet()).status).toBe(403);
  });
});
