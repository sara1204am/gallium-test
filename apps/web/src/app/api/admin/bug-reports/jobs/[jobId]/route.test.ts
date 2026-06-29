import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import type { RequestContext } from '@/server/http/context';

const mockLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() };
const mockCtx = { requestId: 'test-request-id', ip: '127.0.0.1', prisma: {}, redis: {}, logger: mockLogger } as unknown as RequestContext;

vi.mock('@/server/http/context', () => ({
  buildContext: vi.fn(() => mockCtx),
  extractIp: vi.fn(() => '127.0.0.1'),
}));

vi.mock('@/server/http/with-auth', () => {
  // biome-ignore lint/suspicious/noExplicitAny: test harness passthrough mirroring the wrapper's generic signature.
  const withAuth = (handler: any) => async (req: any, routeCtx?: any) => {
    const { fromHttpError } = await import('@/server/http/response');
    const { HttpError, ValidationError } = await import('@/server/http/errors');
    const { ZodError } = await import('zod');
    const claims = { sub: 'user-1', email: 'staff@example.com', roles: ['admin'], officeIds: ['office-1'] };
    try {
      const params = routeCtx?.params ? await routeCtx.params : {};
      return await handler({ req, ctx: mockCtx, claims, params });
    } catch (e) {
      if (e instanceof ZodError) return fromHttpError(new ValidationError(e.flatten()));
      if (e instanceof HttpError) return fromHttpError(e);
      return Response.json({ error: { code: 'internal' } }, { status: 500 });
    }
  };
  return { withAuth, requireAuth: vi.fn() };
});

const enforce = vi.fn().mockResolvedValue(true);
vi.mock('@/server/auth/acl', () => ({ enforce: (...a: unknown[]) => enforce(...a) }));

const pdfGetJob = vi.fn();
const analyticsGetJob = vi.fn();
vi.mock('@/server/queues/bug-report-pdf.queue', () => ({
  bugReportPdfQueue: { getJob: (...a: unknown[]) => pdfGetJob(...a) },
}));
vi.mock('@/server/queues/bug-report-analytics.queue', () => ({
  bugReportAnalyticsQueue: { getJob: (...a: unknown[]) => analyticsGetJob(...a) },
}));

const JOB = 'job-1';

async function callGet(qs = ''): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest(`http://localhost/api/admin/bug-reports/jobs/${JOB}${qs}`), {
    params: Promise.resolve({ jobId: JOB }),
  });
}

describe('GET /api/admin/bug-reports/jobs/[jobId]', () => {
  beforeEach(() => {
    enforce.mockReset().mockResolvedValue(true);
    pdfGetJob.mockReset();
    analyticsGetJob.mockReset();
  });

  it('returns the completed result (200) from the default pdf queue', async () => {
    pdfGetJob.mockResolvedValue({
      getState: vi.fn().mockResolvedValue('completed'),
      returnvalue: { key: 'out.pdf' },
    });
    const res = await callGet();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: 'done', result: { key: 'out.pdf' } });
    expect(pdfGetJob).toHaveBeenCalledWith(JOB);
  });

  it('reports running with progress for an active job', async () => {
    pdfGetJob.mockResolvedValue({ getState: vi.fn().mockResolvedValue('active'), progress: 42 });
    const res = await callGet();
    expect(await res.json()).toEqual({ status: 'running', progress: 42 });
  });

  it('routes to the analytics queue when ?queue=bug-report-analytics', async () => {
    analyticsGetJob.mockResolvedValue({ getState: vi.fn().mockResolvedValue('waiting') });
    const res = await callGet('?queue=bug-report-analytics');
    expect(await res.json()).toEqual({ status: 'pending' });
    expect(analyticsGetJob).toHaveBeenCalledWith(JOB);
    expect(pdfGetJob).not.toHaveBeenCalled();
  });

  it('returns 404 when the job does not exist', async () => {
    pdfGetJob.mockResolvedValue(null);
    expect((await callGet()).status).toBe(404);
  });

  it('returns 403 when the permission check denies', async () => {
    enforce.mockResolvedValue(false);
    expect((await callGet()).status).toBe(403);
    expect(pdfGetJob).not.toHaveBeenCalled();
  });
});
