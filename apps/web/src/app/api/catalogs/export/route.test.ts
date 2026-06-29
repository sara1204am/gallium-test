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

const exportCatalogs = vi.fn();
vi.mock('@/server/services/catalog-export.service', () => ({
  exportCatalogs: (...a: unknown[]) => exportCatalogs(...a),
}));

async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest('http://localhost/api/catalogs/export', {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req, { params: Promise.resolve({}) });
}

const goodBody = { catalogIds: ['cat-1'], format: 'csv' as const };

describe('POST /api/catalogs/export', () => {
  beforeEach(() => exportCatalogs.mockReset());

  it('streams the export as an attachment (200)', async () => {
    exportCatalogs.mockResolvedValue({ data: Buffer.from('a,b'), mimeType: 'text/csv', fileName: 'catalogs.csv' });
    const res = await callPost(goodBody);
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('text/csv');
    expect(res.headers.get('content-disposition')).toContain('catalogs.csv');
    expect(exportCatalogs).toHaveBeenCalledWith(mockCtx, expect.objectContaining({ catalogIds: ['cat-1'], format: 'csv' }));
  });

  it('rejects an invalid format with 400 (never exports)', async () => {
    const res = await callPost({ ...goodBody, format: 'pdf' });
    expect(res.status).toBe(400);
    expect(exportCatalogs).not.toHaveBeenCalled();
  });

  it('rejects an empty catalogIds array with 400 (never exports)', async () => {
    const res = await callPost({ catalogIds: [], format: 'csv' });
    expect(res.status).toBe(400);
    expect(exportCatalogs).not.toHaveBeenCalled();
  });

  it('returns 400 on a non-JSON body', async () => {
    const { POST } = await import('./route');
    const req = new NextRequest('http://localhost/api/catalogs/export', {
      method: 'POST', body: 'nope', headers: { 'content-type': 'application/json' },
    });
    expect((await POST(req, { params: Promise.resolve({}) })).status).toBe(400);
  });
});
