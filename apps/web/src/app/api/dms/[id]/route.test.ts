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

const getDetail = vi.fn();
const updateMetadata = vi.fn();
const softDeleteDocument = vi.fn();
vi.mock('@/server/services/dms.service', () => ({
  getDetail: (...a: unknown[]) => getDetail(...a),
  updateMetadata: (...a: unknown[]) => updateMetadata(...a),
  softDeleteDocument: (...a: unknown[]) => softDeleteDocument(...a),
}));

const ID = '11111111-1111-1111-1111-111111111111';
const params = Promise.resolve({ id: ID });

async function callGet(): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest(`http://localhost/api/dms/${ID}`), { params });
}
async function callPatch(body: unknown): Promise<Response> {
  const { PATCH } = await import('./route');
  const req = new NextRequest(`http://localhost/api/dms/${ID}`, {
    method: 'PATCH', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return PATCH(req, { params });
}
async function callDelete(): Promise<Response> {
  const { DELETE } = await import('./route');
  return DELETE(new NextRequest(`http://localhost/api/dms/${ID}`, { method: 'DELETE' }), { params });
}

describe('GET/PATCH/DELETE /api/dms/[id]', () => {
  beforeEach(() => {
    getDetail.mockReset();
    updateMetadata.mockReset();
    softDeleteDocument.mockReset();
  });

  it('GET returns the document detail (200) scoped by id', async () => {
    getDetail.mockResolvedValue({ id: ID, name: 'Passport' });
    const res = await callGet();
    expect(res.status).toBe(200);
    expect(getDetail).toHaveBeenCalledWith(mockCtx, ['admin'], ID);
  });

  it('GET maps a NotFoundError to 404', async () => {
    const { NotFoundError } = await import('@/server/http/errors');
    getDetail.mockRejectedValue(new NotFoundError('dms'));
    expect((await callGet()).status).toBe(404);
  });

  it('PATCH updates metadata (200)', async () => {
    updateMetadata.mockResolvedValue({ id: ID, name: 'Renamed' });
    const res = await callPatch({ name: 'Renamed' });
    expect(res.status).toBe(200);
    expect(updateMetadata).toHaveBeenCalledWith(mockCtx, ['admin'], ID, { name: 'Renamed' });
  });

  it('PATCH rejects unknown fields (.strict) with 400', async () => {
    const res = await callPatch({ bogus: true });
    expect(res.status).toBe(400);
    expect(updateMetadata).not.toHaveBeenCalled();
  });

  it('DELETE soft-deletes (200)', async () => {
    softDeleteDocument.mockResolvedValue({ ok: true });
    const res = await callDelete();
    expect(res.status).toBe(200);
    expect(softDeleteDocument).toHaveBeenCalledWith(mockCtx, ['admin'], ID);
  });

  it('DELETE maps a ForbiddenError to 403', async () => {
    const { ForbiddenError } = await import('@/server/http/errors');
    softDeleteDocument.mockRejectedValue(new ForbiddenError('forbidden'));
    expect((await callDelete()).status).toBe(403);
  });
});
