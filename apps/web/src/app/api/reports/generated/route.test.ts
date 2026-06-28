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

const listGeneratedReports = vi.fn();
vi.mock('@/server/services/report-history.service', () => ({
  listGeneratedReports: (...a: unknown[]) => listGeneratedReports(...a),
}));

async function callGet(qs = ''): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest(`http://localhost/api/reports/generated${qs}`), { params: Promise.resolve({}) });
}

describe('GET /api/reports/generated', () => {
  beforeEach(() => {
    listGeneratedReports.mockReset();
  });

  it('lists generated reports with the parsed query (200)', async () => {
    listGeneratedReports.mockResolvedValue({ items: [], nextCursor: null });
    const res = await callGet('?status=done&limit=10');
    expect(res.status).toBe(200);
    expect(listGeneratedReports).toHaveBeenCalledWith(
      expect.objectContaining({ userId: 'user-1', status: 'done', limit: 10 }),
    );
  });

  it('defaults limit to 25 when omitted', async () => {
    listGeneratedReports.mockResolvedValue({ items: [] });
    await callGet();
    expect(listGeneratedReports).toHaveBeenCalledWith(expect.objectContaining({ limit: 25 }));
  });

  it('rejects an invalid status with 400', async () => {
    const res = await callGet('?status=bogus');
    expect(res.status).toBe(400);
    expect(listGeneratedReports).not.toHaveBeenCalled();
  });
});
