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

// enforceFe() (../_helpers/fe-auth) calls enforce() — gate the Casbin boundary.
const enforce = vi.fn();
vi.mock('@/server/auth/acl', () => ({ enforce: (...a: unknown[]) => enforce(...a) }));

const listComponents = vi.fn();
const createComponentService = vi.fn();
vi.mock('@/server/services/form-engine/authoring.service', () => ({
  listComponents: (...a: unknown[]) => listComponents(...a),
  createComponentService: (...a: unknown[]) => createComponentService(...a),
}));

async function callGet(): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest('http://localhost/api/form-engine/components'), { params: Promise.resolve({}) });
}
async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest('http://localhost/api/form-engine/components', {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req, { params: Promise.resolve({}) });
}

describe('GET/POST /api/form-engine/components', () => {
  beforeEach(() => {
    enforce.mockReset().mockResolvedValue(true);
    listComponents.mockReset();
    createComponentService.mockReset();
  });

  it('GET lists components (200)', async () => {
    listComponents.mockResolvedValue([{ id: 'c1' }]);
    const res = await callGet();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual([{ id: 'c1' }]);
    expect(enforce).toHaveBeenCalledWith(['admin'], 'form-engine', 'read');
  });

  it('POST creates a component (201)', async () => {
    createComponentService.mockResolvedValue({ id: 'c2', name: 'Intake' });
    const res = await callPost({ name: 'Intake' });
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ id: 'c2', name: 'Intake' });
    expect(createComponentService).toHaveBeenCalledWith(mockCtx, expect.objectContaining({ name: 'Intake' }));
  });

  it('POST rejects unknown fields (.strict) with 400', async () => {
    const res = await callPost({ name: 'x', bogus: true });
    expect(res.status).toBe(400);
    expect(createComponentService).not.toHaveBeenCalled();
  });

  it('POST returns 403 when Casbin denies authoring', async () => {
    enforce.mockResolvedValueOnce(false);
    const res = await callPost({ name: 'x' });
    expect(res.status).toBe(403);
    expect(createComponentService).not.toHaveBeenCalled();
  });
});
