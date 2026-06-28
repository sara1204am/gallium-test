import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

// ── harness mocks (mirrors app/api/**/route.test.ts) ──────────────────────────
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

const exportContactsService = vi.fn();
vi.mock('@/server/services/address-book.service', () => ({
  exportContactsService: (...a: unknown[]) => exportContactsService(...a),
}));

const exportContacts = vi.fn();
vi.mock('@/lib/contact-export', () => ({
  exportContacts: (...a: unknown[]) => exportContacts(...a),
}));

async function callGet(qs = ''): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest(`http://localhost/api/address-book/export${qs}`), { params: Promise.resolve({}) });
}

describe('GET /api/address-book/export', () => {
  beforeEach(() => {
    exportContactsService.mockReset().mockResolvedValue([{ firstName: 'Ada' }]);
    exportContacts.mockReset().mockResolvedValue({
      content: Buffer.from('first,last\nAda,'),
      mimeType: 'text/csv',
      filename: 'contacts.csv',
    });
  });

  it('streams the export file with headers (200)', async () => {
    const res = await callGet('?format=csv');
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('text/csv');
    expect(res.headers.get('content-disposition')).toContain('contacts.csv');
    expect(res.headers.get('x-total-count')).toBe('1');
    expect(exportContactsService).toHaveBeenCalledWith(mockCtx, ['admin'], 'csv', expect.any(Object));
    expect(exportContacts).toHaveBeenCalledWith([{ firstName: 'Ada' }], 'csv');
  });

  it('rejects an invalid format with 400', async () => {
    const res = await callGet('?format=pdf');
    expect(res.status).toBe(400);
    expect(exportContactsService).not.toHaveBeenCalled();
  });

  it('maps a service ForbiddenError to 403', async () => {
    const { ForbiddenError } = await import('@/server/http/errors');
    exportContactsService.mockRejectedValue(new ForbiddenError('forbidden'));
    expect((await callGet('?format=csv')).status).toBe(403);
  });
});
