import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import type { RequestContext } from '@/server/http/context';

// ── harness mocks (mirrors app/api/**/route.test.ts) ──────────────────────────
const mockLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() };
const mockCtx = {
  requestId: 'test-request-id', ip: '127.0.0.1', prisma: {}, redis: {}, logger: mockLogger,
} as unknown as RequestContext;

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

// SSRF validator — allow by default; throw to mark a URL private.
const validateDatasourceUrl = vi.fn();
vi.mock('@/server/reports/datasource-resolver', () => ({
  validateDatasourceUrl: (...a: unknown[]) => validateDatasourceUrl(...a),
}));

async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest('http://localhost/api/reports/wizard/rest-fetch', {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req, { params: Promise.resolve({}) });
}

const fetchMock = vi.fn();

describe('POST /api/reports/wizard/rest-fetch', () => {
  beforeEach(() => {
    validateDatasourceUrl.mockReset().mockReturnValue(undefined);
    fetchMock.mockReset();
    vi.stubGlobal('fetch', fetchMock);
  });
  afterEach(() => {
    vi.unstubAllGlobals();
  });

  it('fetches the external API and returns rows + columns', async () => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify([{ a: 1, b: 2 }, { a: 3 }]), { status: 200 }),
    );
    const res = await callPost({ url: 'https://api.example.com/data' });
    expect(res.status).toBe(200);
    const out = (await res.json()) as { rows: unknown[]; totalRows: number; columns: string[] };
    expect(out.rows).toEqual([{ a: 1, b: 2 }, { a: 3 }]);
    expect(out.totalRows).toBe(2);
    expect(out.columns.sort()).toEqual(['a', 'b']);
    expect(fetchMock).toHaveBeenCalledWith('https://api.example.com/data', expect.objectContaining({ method: 'GET' }));
  });

  it('finds a nested data array', async () => {
    fetchMock.mockResolvedValue(
      new Response(JSON.stringify({ meta: { n: 1 }, data: [{ x: 'a' }] }), { status: 200 }),
    );
    const res = await callPost({ url: 'https://api.example.com/data' });
    const out = (await res.json()) as { rows: unknown[] };
    expect(out.rows).toEqual([{ x: 'a' }]);
  });

  it('interpolates {{params.x}} into the URL', async () => {
    fetchMock.mockResolvedValue(new Response(JSON.stringify([{ a: 1 }]), { status: 200 }));
    await callPost({ url: 'https://api.example.com/{{params.id}}', params: { id: '42' } });
    expect(fetchMock).toHaveBeenCalledWith('https://api.example.com/42', expect.anything());
  });

  it('rejects an invalid body (non-URL) with 400 and never fetches', async () => {
    const res = await callPost({ url: 'not-a-url' });
    expect(res.status).toBe(400);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('blocks a private/SSRF URL (403 in payload, never fetches)', async () => {
    validateDatasourceUrl.mockImplementation(() => { throw new Error('blocked'); });
    const res = await callPost({ url: 'https://169.254.169.254/latest' });
    expect(res.status).toBe(200);
    const out = (await res.json()) as { statusCode: number };
    expect(out.statusCode).toBe(403);
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it('surfaces an upstream non-2xx with its status in the payload', async () => {
    fetchMock.mockResolvedValue(new Response('boom', { status: 502, statusText: 'Bad Gateway' }));
    const res = await callPost({ url: 'https://api.example.com/data' });
    const out = (await res.json()) as { statusCode: number; error: string };
    expect(out.statusCode).toBe(502);
    expect(out.error).toContain('502');
  });

  it('reports non-JSON upstream responses', async () => {
    fetchMock.mockResolvedValue(new Response('<html>', { status: 200 }));
    const res = await callPost({ url: 'https://api.example.com/data' });
    const out = (await res.json()) as { error: string };
    expect(out.error).toContain('JSON');
  });

  it('reports an aborted (timeout) fetch as a 500-payload', async () => {
    fetchMock.mockRejectedValue(Object.assign(new Error('aborted'), { name: 'AbortError' }));
    const res = await callPost({ url: 'https://api.example.com/data' });
    const out = (await res.json()) as { statusCode: number; error: string };
    expect(out.statusCode).toBe(500);
    expect(out.error).toContain('expiró');
  });
});
