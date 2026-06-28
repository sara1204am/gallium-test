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

const toggleServiceActivityService = vi.fn();
vi.mock('@/server/services/org-link.service', () => ({
  toggleServiceActivityService: (...a: unknown[]) => toggleServiceActivityService(...a),
}));

const ID = '11111111-1111-1111-1111-111111111111';
const LINK = '33333333-3333-3333-3333-333333333333';
const params = Promise.resolve({ id: ID, linkId: LINK });
const url = `http://localhost/api/admin/services/${ID}/activities/${LINK}`;

async function callPatch(body: unknown): Promise<Response> {
  const { PATCH } = await import('./route');
  const req = new NextRequest(url, {
    method: 'PATCH', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return PATCH(req, { params });
}
async function callDelete(): Promise<Response> {
  const { DELETE } = await import('./route');
  return DELETE(new NextRequest(url, { method: 'DELETE' }), { params });
}

describe('PATCH/DELETE /api/admin/services/[id]/activities/[linkId]', () => {
  beforeEach(() => {
    toggleServiceActivityService.mockReset();
  });

  it('PATCH toggles the link enabled and returns 200', async () => {
    toggleServiceActivityService.mockResolvedValue({ id: LINK, enabled: true });
    const res = await callPatch({ enabled: true });
    expect(res.status).toBe(200);
    expect(toggleServiceActivityService).toHaveBeenCalledWith(mockCtx, LINK, true);
  });

  it('PATCH rejects an invalid body with 400', async () => {
    const res = await callPatch({ enabled: 'nope', extra: 1 });
    expect(res.status).toBe(400);
    expect(toggleServiceActivityService).not.toHaveBeenCalled();
  });

  it('PATCH maps a thrown service error to its status (404)', async () => {
    const { NotFoundError } = await import('@/server/http/errors');
    toggleServiceActivityService.mockRejectedValueOnce(new NotFoundError('link'));
    expect((await callPatch({ enabled: false })).status).toBe(404);
  });

  it('DELETE detaches (toggle off) and returns ok', async () => {
    toggleServiceActivityService.mockResolvedValue({ id: LINK, enabled: false });
    const res = await callDelete();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(toggleServiceActivityService).toHaveBeenCalledWith(mockCtx, LINK, false);
  });

  it('DELETE maps a thrown service error to its status (403)', async () => {
    const { ForbiddenError } = await import('@/server/http/errors');
    toggleServiceActivityService.mockRejectedValueOnce(new ForbiddenError('forbidden'));
    expect((await callDelete()).status).toBe(403);
  });
});
