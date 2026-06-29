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

const getReportDownload = vi.fn();
vi.mock('@/server/services/report-generated.service', () => ({
  getReportDownload: (...a: unknown[]) => getReportDownload(...a),
}));

const JOB = 'job-1';
const params = Promise.resolve({ jobId: JOB });
async function callGet(): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest(`http://localhost/api/reports/download/${JOB}`), { params });
}

describe('GET /api/reports/download/[jobId]', () => {
  beforeEach(() => {
    getReportDownload.mockReset();
  });

  it('streams the file as an attachment when ready (200)', async () => {
    getReportDownload.mockResolvedValue({
      ready: true,
      body: new Uint8Array([1, 2, 3]),
      contentType: 'application/pdf',
      filename: 'report.pdf',
    });
    const res = await callGet();
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('application/pdf');
    expect(res.headers.get('content-disposition')).toContain('report.pdf');
    expect(getReportDownload).toHaveBeenCalledWith(JOB, { userId: 'user-1', roles: ['admin'] });
  });

  it('returns 409 when the report is not ready', async () => {
    getReportDownload.mockResolvedValue({ ready: false, status: 'processing' });
    const res = await callGet();
    expect(res.status).toBe(409);
    expect(await res.json()).toEqual({ error: 'Report is not ready', status: 'processing' });
  });

  it('maps a service NotFoundError to 404', async () => {
    const { NotFoundError } = await import('@/server/http/errors');
    getReportDownload.mockRejectedValueOnce(new NotFoundError('job'));
    expect((await callGet()).status).toBe(404);
  });
});
