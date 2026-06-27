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

const enforce = vi.fn();
vi.mock('@/server/auth/acl', () => ({ enforce: (...a: unknown[]) => enforce(...a) }));

const listBugReportsService = vi.fn();
vi.mock('@/server/services/bug-report.service', () => ({
  listBugReportsService: (...a: unknown[]) => listBugReportsService(...a),
}));

const queueAdd = vi.fn();
vi.mock('@/server/queues/bug-report-pdf.queue', () => ({
  bugReportPdfQueue: { add: (...a: unknown[]) => queueAdd(...a) },
}));

async function callGet(qs: string): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest(`http://localhost/api/admin/bug-reports/export?${qs}`), {
    params: Promise.resolve({}),
  });
}

describe('GET /api/admin/bug-reports/export', () => {
  beforeEach(() => {
    enforce.mockReset().mockResolvedValue(true);
    listBugReportsService.mockReset();
    queueAdd.mockReset();
  });

  it('streams a CSV (200) for format=csv with parsed filters', async () => {
    listBugReportsService.mockResolvedValue({
      items: [
        {
          id: 'b1', title: 'Crash', description: 'boom', severity: 'high', priority: 'P1',
          status: 'open', pageUrl: '/x', createdAt: new Date('2026-01-01T00:00:00Z'),
          updatedAt: new Date('2026-01-02T00:00:00Z'), assigneeEmail: 'a@x.com', userId: 'u9',
        },
      ],
    });
    const res = await callGet('format=csv&status=open');
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toContain('text/csv');
    expect(await res.text()).toContain('Crash');
    expect(listBugReportsService).toHaveBeenCalledWith(
      mockCtx,
      expect.objectContaining({ status: 'open', limit: 200 }),
    );
  });

  it('queues a PDF job (200) for format=pdf', async () => {
    queueAdd.mockResolvedValue({ id: 'job-7' });
    const res = await callGet('format=pdf');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ jobId: 'job-7', status: 'queued' });
    expect(queueAdd).toHaveBeenCalledWith('bug-report-pdf', expect.objectContaining({ type: 'list', requestedBy: 'user-1' }));
  });

  it('rejects an invalid format with 400', async () => {
    const res = await callGet('format=xml');
    expect(res.status).toBe(400);
    expect(listBugReportsService).not.toHaveBeenCalled();
    expect(queueAdd).not.toHaveBeenCalled();
  });

  it('returns 403 when the ACL denies bug-report read', async () => {
    enforce.mockResolvedValue(false);
    const res = await callGet('format=csv');
    expect(res.status).toBe(403);
    expect(listBugReportsService).not.toHaveBeenCalled();
  });
});
