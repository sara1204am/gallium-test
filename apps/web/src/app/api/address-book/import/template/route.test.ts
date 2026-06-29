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

const exportTemplate = vi.fn();
vi.mock('@/lib/contact-export', () => ({ exportTemplate: (...a: unknown[]) => exportTemplate(...a) }));

async function callGet(qs = ''): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest(`http://localhost/api/address-book/import/template${qs}`), { params: Promise.resolve({}) });
}

describe('GET /api/address-book/import/template', () => {
  beforeEach(() =>
    exportTemplate.mockReset().mockResolvedValue({
      content: Buffer.from('a,b,c'),
      mimeType: 'text/csv',
      filename: 'contacts-template.csv',
    }),
  );

  it('defaults to csv and streams the attachment (200)', async () => {
    const res = await callGet();
    expect(res.status).toBe(200);
    expect(exportTemplate).toHaveBeenCalledWith('csv');
    expect(res.headers.get('content-type')).toBe('text/csv');
    expect(res.headers.get('content-disposition')).toContain('contacts-template.csv');
  });

  it('uses xlsx when format=xlsx', async () => {
    exportTemplate.mockResolvedValue({ content: Buffer.from('x'), mimeType: 'application/xlsx', filename: 't.xlsx' });
    const res = await callGet('?format=xlsx');
    expect(res.status).toBe(200);
    expect(exportTemplate).toHaveBeenCalledWith('xlsx');
  });

  it('falls back to csv for an unknown format', async () => {
    await callGet('?format=pdf');
    expect(exportTemplate).toHaveBeenCalledWith('csv');
  });
});
