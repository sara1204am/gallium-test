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

const listBindingsService = vi.fn();
const createBindingService = vi.fn();
vi.mock('@/server/services/outcome.service', () => ({
  listBindingsService: (...a: unknown[]) => listBindingsService(...a),
  createBindingService: (...a: unknown[]) => createBindingService(...a),
}));

async function callGet(qs = ''): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest(`http://localhost/api/admin/indicator-bindings${qs}`), { params: Promise.resolve({}) });
}
async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest('http://localhost/api/admin/indicator-bindings', {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req, { params: Promise.resolve({}) });
}

const goodBody = {
  formDefinitionId: 'fd-1', fieldName: 'q1', indicatorId: 'ind-1', scaleId: 'scale-1',
};

describe('GET/POST /api/admin/indicator-bindings', () => {
  beforeEach(() => {
    listBindingsService.mockReset();
    createBindingService.mockReset();
  });

  it('GET lists bindings (200)', async () => {
    listBindingsService.mockResolvedValue({ rows: [] });
    const res = await callGet('?formDefinitionId=fd-1');
    expect(res.status).toBe(200);
    expect(listBindingsService).toHaveBeenCalledWith(mockCtx, expect.objectContaining({ formDefinitionId: 'fd-1' }));
  });

  it('GET rejects a bad query with 400', async () => {
    const res = await callGet('?limit=0');
    expect(res.status).toBe(400);
  });

  it('POST creates a binding (201)', async () => {
    createBindingService.mockResolvedValue({ id: 'bind-1' });
    const res = await callPost(goodBody);
    expect(res.status).toBe(201);
    expect(createBindingService).toHaveBeenCalledWith(mockCtx, expect.objectContaining(goodBody));
  });

  it('POST rejects a body missing indicatorId with 400', async () => {
    const { indicatorId, ...rest } = goodBody;
    void indicatorId;
    const res = await callPost(rest);
    expect(res.status).toBe(400);
    expect(createBindingService).not.toHaveBeenCalled();
  });

  it('POST maps a thrown ConflictError to 409', async () => {
    const { ConflictError } = await import('@/server/http/errors');
    createBindingService.mockRejectedValue(new ConflictError('dup'));
    expect((await callPost(goodBody)).status).toBe(409);
  });
});
