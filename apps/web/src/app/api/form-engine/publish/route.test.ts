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

const resolveSingletonProjectId = vi.fn();
vi.mock('@/server/services/form-engine/authoring.service', () => ({
  resolveSingletonProjectId: (...a: unknown[]) => resolveSingletonProjectId(...a),
}));
const publish = vi.fn();
vi.mock('@/server/services/form-engine/publish.service', () => ({ publish: (...a: unknown[]) => publish(...a) }));

async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest('http://localhost/api/form-engine/publish', {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req, { params: Promise.resolve({}) });
}

describe('POST /api/form-engine/publish', () => {
  beforeEach(() => {
    enforce.mockReset().mockResolvedValue(true);
    resolveSingletonProjectId.mockReset().mockResolvedValue('proj-1');
    publish.mockReset();
  });

  it('publishes the active package (200)', async () => {
    publish.mockResolvedValue({ applied: 5 });
    const res = await callPost({});
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ applied: 5 });
    expect(publish).toHaveBeenCalledWith(mockCtx, 'proj-1');
  });

  it('returns 403 when Casbin denies publish', async () => {
    enforce.mockResolvedValue(false);
    expect((await callPost({})).status).toBe(403);
    expect(publish).not.toHaveBeenCalled();
  });

  it('rejects an unknown body field (.strict) with 400', async () => {
    const res = await callPost({ bogus: true });
    expect(res.status).toBe(400);
  });

  it('404 when there is no form-engine project', async () => {
    resolveSingletonProjectId.mockResolvedValue(null);
    expect((await callPost({})).status).toBe(404);
  });
});
