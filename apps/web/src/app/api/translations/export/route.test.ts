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

const buildExport = vi.fn();
vi.mock('@/server/services/translations/export.service', () => ({
  ExportService: class {
    buildExport = (...a: unknown[]) => buildExport(...a);
  },
}));

async function callGet(qs = ''): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest(`http://localhost/api/translations/export?${qs}`), { params: Promise.resolve({}) });
}

describe('GET /api/translations/export', () => {
  beforeEach(() => {
    buildExport.mockReset();
  });

  it('streams the built export with the right headers (200)', async () => {
    buildExport.mockResolvedValue({
      data: Buffer.from('{"a":"1"}'), contentType: 'application/json', filename: 'en.json',
    });
    const res = await callGet('status=draft&format=single&lang=en');
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('application/json');
    expect(res.headers.get('content-disposition')).toContain('en.json');
    expect(buildExport).toHaveBeenCalledWith(
      expect.objectContaining({ status: 'draft', format: 'single', lang: 'en' }),
    );
  });

  it('rejects an invalid query (.strict) with 400', async () => {
    const res = await callGet('format=tar');
    expect(res.status).toBe(400);
    expect(buildExport).not.toHaveBeenCalled();
  });

  it('maps a service error to the right status', async () => {
    const { NotFoundError } = await import('@/server/http/errors');
    buildExport.mockRejectedValue(new NotFoundError('lang'));
    expect((await callGet()).status).toBe(404);
  });
});
