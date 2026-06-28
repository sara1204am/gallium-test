import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mockLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() };
const mockCtx = { requestId: 'r', ip: '127.0.0.1', prisma: {}, redis: {}, logger: mockLogger };

vi.mock('@/server/http/context', () => ({
  buildContext: vi.fn(() => mockCtx),
  extractIp: vi.fn(() => '127.0.0.1'),
}));

vi.mock('@/server/http/with-auth', () => {
  const claims = { sub: 'user-1', email: 'staff@example.com', roles: ['admin'], officeIds: ['o1'] };
  // biome-ignore lint/suspicious/noExplicitAny: test harness passthrough.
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

const buildPackage = vi.fn();
vi.mock('@/server/services/form-engine/publish.service', () => ({
  buildPackage: (...a: unknown[]) => buildPackage(...a),
}));

async function callGet(): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest('http://localhost/api/form-engine/package'), { params: Promise.resolve({}) });
}

describe('GET /api/form-engine/package', () => {
  beforeEach(() => {
    enforce.mockReset().mockResolvedValue(true);
    resolveSingletonProjectId.mockReset().mockResolvedValue('proj-1');
    buildPackage.mockReset().mockResolvedValue({ pkg: { version: '0.4.0' }, expressionIssues: [] });
  });

  it('returns the package and expression issues (200)', async () => {
    const res = await callGet();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ package: { version: '0.4.0' }, expressionIssues: [] });
  });

  it('returns 403 when Casbin denies read', async () => {
    enforce.mockResolvedValueOnce(false);
    expect((await callGet()).status).toBe(403);
    expect(resolveSingletonProjectId).not.toHaveBeenCalled();
  });

  it('returns 404 when there is no form-engine project', async () => {
    resolveSingletonProjectId.mockResolvedValueOnce(null);
    expect((await callGet()).status).toBe(404);
    expect(buildPackage).not.toHaveBeenCalled();
  });

  it('maps an unexpected service error to 500', async () => {
    buildPackage.mockRejectedValueOnce(new Error('boom'));
    expect((await callGet()).status).toBe(500);
  });
});
