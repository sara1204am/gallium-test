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

const addDependencyService = vi.fn();
const removeDependencyService = vi.fn();
vi.mock('@/server/services/catalog.service', () => ({
  addDependencyService: (...a: unknown[]) => addDependencyService(...a),
  removeDependencyService: (...a: unknown[]) => removeDependencyService(...a),
}));

const ID = 'cat-1';
async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest(`http://localhost/api/catalogs/${ID}/deps`, {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req, { params: Promise.resolve({ id: ID }) });
}
async function callDelete(qs = ''): Promise<Response> {
  const { DELETE } = await import('./route');
  return DELETE(new NextRequest(`http://localhost/api/catalogs/${ID}/deps${qs}`, { method: 'DELETE' }), {
    params: Promise.resolve({ id: ID }),
  });
}

describe('POST/DELETE /api/catalogs/[id]/deps', () => {
  beforeEach(() => {
    addDependencyService.mockReset();
    removeDependencyService.mockReset();
  });

  it('POST adds a dependency (200)', async () => {
    addDependencyService.mockResolvedValue(undefined);
    const res = await callPost({ parentId: 'cat-0' });
    expect(res.status).toBe(200);
    expect(addDependencyService).toHaveBeenCalledWith(mockCtx, ID, 'cat-0');
  });

  it('POST rejects a missing parentId with 400 (never adds)', async () => {
    const res = await callPost({});
    expect(res.status).toBe(400);
    expect(addDependencyService).not.toHaveBeenCalled();
  });

  it('DELETE removes a dependency (200)', async () => {
    removeDependencyService.mockResolvedValue(undefined);
    const res = await callDelete('?parentId=cat-0');
    expect(res.status).toBe(200);
    expect(removeDependencyService).toHaveBeenCalledWith(mockCtx, ID, 'cat-0');
  });

  it('DELETE rejects a missing parentId query with 400 (never removes)', async () => {
    const res = await callDelete();
    expect(res.status).toBe(400);
    expect(removeDependencyService).not.toHaveBeenCalled();
  });
});
