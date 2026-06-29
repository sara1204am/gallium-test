import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import type { RequestContext } from '@/server/http/context';

const mockLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() };
const mockCtx = {
  requestId: 'test-request-id', ip: '127.0.0.1',
  user: { id: 'user-1', roles: ['admin'] }, prisma: {}, redis: {}, logger: mockLogger,
} as unknown as RequestContext;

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

const executePrismaQuery = vi.fn();
vi.mock('@/server/reports/prisma-query', () => ({ executePrismaQuery: (...a: unknown[]) => executePrismaQuery(...a) }));
const resolveDatasource = vi.fn();
vi.mock('@/server/reports/datasource-resolver', () => ({ resolveDatasource: (...a: unknown[]) => resolveDatasource(...a) }));
const coerceParams = vi.fn();
vi.mock('@/server/reports/params-validator', () => ({ coerceParams: (...a: unknown[]) => coerceParams(...a) }));

const internalQuery = vi.fn();
vi.mock('@/server/reports/queries', () => ({ whitelistedQueries: { myKey: (...a: unknown[]) => internalQuery(...a) } }));

async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest('http://localhost/api/reports/datasources/preview', {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req, { params: Promise.resolve({}) });
}

describe('POST /api/reports/datasources/preview', () => {
  beforeEach(() => {
    executePrismaQuery.mockReset().mockResolvedValue([{ id: 1 }]);
    resolveDatasource.mockReset().mockResolvedValue([{ id: 2 }]);
    coerceParams.mockReset().mockReturnValue({});
    internalQuery.mockReset().mockResolvedValue([{ id: 3 }]);
  });

  it('runs an internal whitelisted query (200)', async () => {
    const res = await callPost({ type: 'internal', queryKey: 'myKey' });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ rows: [{ id: 3 }] });
    expect(internalQuery).toHaveBeenCalledWith({}, 'user-1');
  });

  it('404 for an unknown internal query key', async () => {
    const res = await callPost({ type: 'internal', queryKey: 'missing' });
    expect(res.status).toBe(404);
  });

  it('runs a prisma-query (200)', async () => {
    const res = await callPost({ type: 'prisma-query', model: 'beneficiary', take: 5 });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ rows: [{ id: 1 }] });
    expect(executePrismaQuery).toHaveBeenCalled();
  });

  it('400 for a prisma-query missing the model', async () => {
    const res = await callPost({ type: 'prisma-query' });
    expect(res.status).toBe(400);
  });

  it('400 on invalid JSON body', async () => {
    const { POST } = await import('./route');
    const req = new NextRequest('http://localhost/api/reports/datasources/preview', {
      method: 'POST', body: '{bad', headers: { 'content-type': 'application/json' },
    });
    const res = await POST(req, { params: Promise.resolve({}) });
    expect(res.status).toBe(400);
  });

  it('400 when an internal query throws', async () => {
    internalQuery.mockRejectedValue(new Error('boom'));
    const res = await callPost({ type: 'internal', queryKey: 'myKey' });
    expect(res.status).toBe(400);
  });
});
