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

const exportAcceptancesService = vi.fn();
vi.mock('@/server/services/consent.service', () => ({
  exportAcceptancesService: (...a: unknown[]) => exportAcceptancesService(...a),
}));

const ID = '11111111-1111-1111-1111-111111111111';
const params = Promise.resolve({ id: ID });

async function callGet(qs = ''): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest(`http://localhost/api/admin/consent/${ID}/acceptances/export${qs}`), { params });
}

describe('GET /api/admin/consent/[id]/acceptances/export', () => {
  beforeEach(() => {
    exportAcceptancesService.mockReset();
  });

  it('returns a CSV attachment (200) with the version filename', async () => {
    exportAcceptancesService.mockResolvedValue({ versionId: 'v9', csv: 'a,b\n1,2\n' });
    const res = await callGet('?subjectType=user');
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('text/csv; charset=utf-8');
    expect(res.headers.get('content-disposition')).toBe('attachment; filename="v9-acceptances.csv"');
    expect(await res.text()).toBe('a,b\n1,2\n');
    expect(exportAcceptancesService).toHaveBeenCalledWith(mockCtx, ID, {
      subjectType: 'user', dateFrom: undefined, dateTo: undefined, search: undefined,
    });
  });

  it('rejects an invalid query with 400', async () => {
    const res = await callGet('?subjectType=banana');
    expect(res.status).toBe(400);
    expect(exportAcceptancesService).not.toHaveBeenCalled();
  });

  it('maps a thrown service error to its status (404)', async () => {
    const { NotFoundError } = await import('@/server/http/errors');
    exportAcceptancesService.mockRejectedValueOnce(new NotFoundError('agreement'));
    expect((await callGet()).status).toBe(404);
  });
});
