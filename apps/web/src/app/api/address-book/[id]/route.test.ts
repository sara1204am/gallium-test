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

const getContact = vi.fn();
const updateContactService = vi.fn();
const deleteContactService = vi.fn();
vi.mock('@/server/services/address-book.service', () => ({
  getContact: (...a: unknown[]) => getContact(...a),
  updateContactService: (...a: unknown[]) => updateContactService(...a),
  deleteContactService: (...a: unknown[]) => deleteContactService(...a),
}));

const ID = '11111111-1111-1111-1111-111111111111';
const params = Promise.resolve({ id: ID });

async function callGet(): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest(`http://localhost/api/address-book/${ID}`), { params });
}
async function callPut(body: unknown): Promise<Response> {
  const { PUT } = await import('./route');
  const req = new NextRequest(`http://localhost/api/address-book/${ID}`, {
    method: 'PUT', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return PUT(req, { params });
}
async function callDelete(): Promise<Response> {
  const { DELETE } = await import('./route');
  return DELETE(new NextRequest(`http://localhost/api/address-book/${ID}`, { method: 'DELETE' }), { params });
}

describe('GET/PUT/DELETE /api/address-book/[id]', () => {
  beforeEach(() => {
    getContact.mockReset();
    updateContactService.mockReset();
    deleteContactService.mockReset();
  });

  it('GET returns the contact (200) scoped by id', async () => {
    getContact.mockResolvedValue({ id: ID, firstName: 'Ada' });
    const res = await callGet();
    expect(res.status).toBe(200);
    expect(getContact).toHaveBeenCalledWith(mockCtx, ['admin'], ID);
  });

  it('GET maps a NotFoundError to 404', async () => {
    const { NotFoundError } = await import('@/server/http/errors');
    getContact.mockRejectedValue(new NotFoundError('contact'));
    expect((await callGet()).status).toBe(404);
  });

  it('PUT updates and returns 200', async () => {
    updateContactService.mockResolvedValue({ id: ID, firstName: 'Grace' });
    const res = await callPut({ firstName: 'Grace' });
    expect(res.status).toBe(200);
    expect(updateContactService).toHaveBeenCalledWith(mockCtx, ['admin'], ID, 'user-1', { firstName: 'Grace' });
  });

  it('PUT rejects an empty body with 400', async () => {
    const res = await callPut({});
    expect(res.status).toBe(400);
    expect(updateContactService).not.toHaveBeenCalled();
  });

  it('DELETE removes the contact and returns 204', async () => {
    deleteContactService.mockResolvedValue(undefined);
    const res = await callDelete();
    expect(res.status).toBe(204);
    expect(deleteContactService).toHaveBeenCalledWith(mockCtx, ['admin'], ID);
  });

  it('DELETE maps a ForbiddenError to 403', async () => {
    const { ForbiddenError } = await import('@/server/http/errors');
    deleteContactService.mockRejectedValue(new ForbiddenError('forbidden'));
    expect((await callDelete()).status).toBe(403);
  });
});
