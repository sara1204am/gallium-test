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

const updateMessageService = vi.fn();
const deleteMessageService = vi.fn();
vi.mock('@/server/services/inbox.service', () => ({
  updateMessageService: (...a: unknown[]) => updateMessageService(...a),
  deleteMessageService: (...a: unknown[]) => deleteMessageService(...a),
}));

const ID = 'msg-1';
const params = Promise.resolve({ id: ID });

function callPatch(body: unknown): Promise<Response> {
  return import('./route').then(({ PATCH }) =>
    PATCH(new NextRequest(`http://localhost/api/inbox/${ID}`, {
      method: 'PATCH', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
    }), { params }),
  );
}
function callDelete(): Promise<Response> {
  return import('./route').then(({ DELETE }) =>
    DELETE(new NextRequest(`http://localhost/api/inbox/${ID}`, { method: 'DELETE' }), { params }),
  );
}

describe('PATCH/DELETE /api/inbox/[id]', () => {
  beforeEach(() => {
    updateMessageService.mockReset();
    deleteMessageService.mockReset();
  });

  it('PATCH updates flags (200)', async () => {
    updateMessageService.mockResolvedValue({ id: ID, read: true });
    const res = await callPatch({ read: true });
    expect(res.status).toBe(200);
    expect(updateMessageService).toHaveBeenCalledWith(mockCtx, ID, { read: true });
  });

  it('PATCH rejects unknown fields with 400', async () => {
    const res = await callPatch({ bogus: true });
    expect(res.status).toBe(400);
    expect(updateMessageService).not.toHaveBeenCalled();
  });

  it('DELETE removes the message (200)', async () => {
    deleteMessageService.mockResolvedValue(undefined);
    const res = await callDelete();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
  });

  it('DELETE maps NotFoundError to 404', async () => {
    const { NotFoundError } = await import('@/server/http/errors');
    deleteMessageService.mockRejectedValue(new NotFoundError('message'));
    expect((await callDelete()).status).toBe(404);
  });
});
