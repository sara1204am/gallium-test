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

const adminList = vi.fn();
const adminCreate = vi.fn();
vi.mock('@/server/services/person-account.service', () => ({
  adminList: (...a: unknown[]) => adminList(...a),
  adminCreate: (...a: unknown[]) => adminCreate(...a),
}));

async function callGet(qs = ''): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest(`http://localhost/api/admin/person-account${qs}`), { params: Promise.resolve({}) });
}
async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest('http://localhost/api/admin/person-account', {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req, { params: Promise.resolve({}) });
}

describe('GET/POST /api/admin/person-account', () => {
  beforeEach(() => {
    adminList.mockReset();
    adminCreate.mockReset();
  });

  it('GET lists with parsed/clamped query params (200)', async () => {
    adminList.mockResolvedValue({ items: [], total: 0 });
    const res = await callGet('?q=ada&status=active&limit=999&offset=-5');
    expect(res.status).toBe(200);
    // limit clamped to 100, offset floored to 0.
    expect(adminList).toHaveBeenCalledWith(mockCtx, { q: 'ada', status: 'active', limit: 100, offset: 0 });
  });

  it('GET ignores an unknown status value (undefined)', async () => {
    adminList.mockResolvedValue({ items: [] });
    await callGet('?status=bogus');
    expect(adminList).toHaveBeenCalledWith(mockCtx, expect.objectContaining({ status: undefined }));
  });

  it('POST creates an account and returns 201 with parsed input', async () => {
    adminCreate.mockResolvedValue({ id: 'pa-1' });
    const res = await callPost({ beneficiaryId: 'b-1', email: 'b@example.com' });
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ account: { id: 'pa-1' } });
    expect(adminCreate).toHaveBeenCalledWith(mockCtx, { beneficiaryId: 'b-1', email: 'b@example.com' });
  });

  it('POST rejects a non-email with 400', async () => {
    const res = await callPost({ beneficiaryId: 'b-1', email: 'nope' });
    expect(res.status).toBe(400);
    expect(adminCreate).not.toHaveBeenCalled();
  });
});
