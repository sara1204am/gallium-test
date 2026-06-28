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

const queryFn = vi.fn();
vi.mock('@/server/reports/queries', () => ({ whitelistedQueries: { 'benef.count': (...a: unknown[]) => queryFn(...a) } }));

async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest('http://localhost/api/reports/wizard/query-preview', {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req, { params: Promise.resolve({}) });
}

describe('POST /api/reports/wizard/query-preview', () => {
  beforeEach(() => queryFn.mockReset());

  it('runs a whitelisted query and returns rows + columns (200)', async () => {
    queryFn.mockResolvedValue([{ a: 1, b: 2 }, { a: 3 }]);
    const res = await callPost({ queryKey: 'benef.count', params: {} });
    expect(res.status).toBe(200);
    const json = await res.json();
    expect(json.totalRows).toBe(2);
    expect(json.columns.sort()).toEqual(['a', 'b']);
  });

  it('400 on an invalid body', async () => {
    const res = await callPost({});
    expect(res.status).toBe(400);
    expect(queryFn).not.toHaveBeenCalled();
  });

  it('404 when the queryKey is not whitelisted', async () => {
    const res = await callPost({ queryKey: 'nope' });
    expect(res.status).toBe(404);
  });

  it('returns a soft error payload (200) when the query throws', async () => {
    queryFn.mockRejectedValueOnce(new Error('db down'));
    const res = await callPost({ queryKey: 'benef.count' });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ rows: [], totalRows: 0, columns: [], error: 'db down' });
  });
});
