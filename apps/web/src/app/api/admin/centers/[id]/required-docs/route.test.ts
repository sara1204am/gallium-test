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

const listRequiredDocsService = vi.fn();
const attachRequiredDocService = vi.fn();
vi.mock('@/server/services/required-doc.service', () => ({
  listRequiredDocsService: (...a: unknown[]) => listRequiredDocsService(...a),
  attachRequiredDocService: (...a: unknown[]) => attachRequiredDocService(...a),
}));

const ID = 'ctr-1';
const params = Promise.resolve({ id: ID });

async function callGet(): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest(`http://localhost/api/admin/centers/${ID}/required-docs`), { params });
}
async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest(`http://localhost/api/admin/centers/${ID}/required-docs`, {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req, { params });
}

describe('GET/POST /api/admin/centers/[id]/required-docs', () => {
  beforeEach(() => {
    listRequiredDocsService.mockReset();
    attachRequiredDocService.mockReset();
  });

  it('GET lists required docs scoped to the center (200)', async () => {
    listRequiredDocsService.mockResolvedValue([{ id: 'd1' }]);
    const res = await callGet();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ rows: [{ id: 'd1' }] });
    expect(listRequiredDocsService).toHaveBeenCalledWith(mockCtx, 'center', ID);
  });

  it('POST attaches a doc (201)', async () => {
    attachRequiredDocService.mockResolvedValue({ id: 'link-1' });
    const res = await callPost({ dmsDefId: 'def-1' });
    expect(res.status).toBe(201);
    expect(attachRequiredDocService).toHaveBeenCalledWith(mockCtx, 'center', ID, 'def-1');
  });

  it('POST rejects a body missing dmsDefId with 400', async () => {
    const res = await callPost({});
    expect(res.status).toBe(400);
    expect(attachRequiredDocService).not.toHaveBeenCalled();
  });

  it('POST maps a thrown NotFoundError to 404', async () => {
    const { NotFoundError } = await import('@/server/http/errors');
    attachRequiredDocService.mockRejectedValue(new NotFoundError('dms_def'));
    expect((await callPost({ dmsDefId: 'def-1' })).status).toBe(404);
  });
});
