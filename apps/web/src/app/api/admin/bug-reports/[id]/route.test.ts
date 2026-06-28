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

// requireBugReportPermission gates on enforce(); toggle false for the 403 path.
const enforce = vi.fn().mockResolvedValue(true);
vi.mock('@/server/auth/acl', () => ({ enforce: (...a: unknown[]) => enforce(...a) }));

const getBugReportDetailService = vi.fn();
const updateBugReportFieldsService = vi.fn();
vi.mock('@/server/services/bug-report.service', () => ({
  getBugReportDetailService: (...a: unknown[]) => getBugReportDetailService(...a),
  updateBugReportFieldsService: (...a: unknown[]) => updateBugReportFieldsService(...a),
}));

const ID = 'bug-1';
const params = Promise.resolve({ id: ID });

async function callGet(): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest(`http://localhost/api/admin/bug-reports/${ID}`), { params });
}
async function callPatch(body: unknown): Promise<Response> {
  const { PATCH } = await import('./route');
  const req = new NextRequest(`http://localhost/api/admin/bug-reports/${ID}`, {
    method: 'PATCH', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return PATCH(req, { params });
}

describe('GET/PATCH /api/admin/bug-reports/[id]', () => {
  beforeEach(() => {
    enforce.mockReset().mockResolvedValue(true);
    getBugReportDetailService.mockReset();
    updateBugReportFieldsService.mockReset();
  });

  it('GET returns the detail (200) scoped by id', async () => {
    getBugReportDetailService.mockResolvedValue({ id: ID, title: 'Boom' });
    const res = await callGet();
    expect(res.status).toBe(200);
    expect(getBugReportDetailService).toHaveBeenCalledWith(mockCtx, ID);
  });

  it('GET returns 403 when the permission check denies', async () => {
    enforce.mockResolvedValue(false);
    expect((await callGet()).status).toBe(403);
    expect(getBugReportDetailService).not.toHaveBeenCalled();
  });

  it('PATCH updates and returns 200 with parsed fields', async () => {
    updateBugReportFieldsService.mockResolvedValue({ id: ID, status: 'closed' });
    const res = await callPatch({ status: 'closed', priority: 'high' });
    expect(res.status).toBe(200);
    expect(updateBugReportFieldsService).toHaveBeenCalledWith(mockCtx, {
      id: ID, userId: 'user-1', status: 'closed', priority: 'high', duplicateOf: undefined,
    });
  });

  it('PATCH rejects an invalid status enum with 400', async () => {
    const res = await callPatch({ status: 'not-a-status' });
    expect(res.status).toBe(400);
    expect(updateBugReportFieldsService).not.toHaveBeenCalled();
  });

  it('PATCH maps a service NotFoundError to 404', async () => {
    const { NotFoundError } = await import('@/server/http/errors');
    updateBugReportFieldsService.mockRejectedValue(new NotFoundError('bug'));
    expect((await callPatch({ status: 'closed' })).status).toBe(404);
  });
});
