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

const updateNoteService = vi.fn();
const deleteNoteService = vi.fn();
vi.mock('@/server/services/beneficiary-note.service', () => ({
  updateNoteService: (...a: unknown[]) => updateNoteService(...a),
  deleteNoteService: (...a: unknown[]) => deleteNoteService(...a),
}));

const ID = '11111111-1111-1111-1111-111111111111';
const NID = '44444444-4444-4444-4444-444444444444';
const params = Promise.resolve({ id: ID, noteId: NID });

async function callPatch(body: unknown): Promise<Response> {
  const { PATCH } = await import('./route');
  const req = new NextRequest(`http://localhost/api/beneficiaries/${ID}/notes/${NID}`, {
    method: 'PATCH', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return PATCH(req, { params });
}
async function callDelete(): Promise<Response> {
  const { DELETE } = await import('./route');
  return DELETE(new NextRequest(`http://localhost/api/beneficiaries/${ID}/notes/${NID}`, { method: 'DELETE' }), { params });
}

describe('PATCH/DELETE /api/beneficiaries/[id]/notes/[noteId]', () => {
  beforeEach(() => {
    updateNoteService.mockReset().mockResolvedValue({ id: NID, body: 'z' });
    deleteNoteService.mockReset().mockResolvedValue(undefined);
  });

  it('PATCH updates and returns 200', async () => {
    const res = await callPatch({ body: 'z' });
    expect(res.status).toBe(200);
    expect(updateNoteService).toHaveBeenCalledWith(mockCtx, ID, NID, { body: 'z' });
  });

  it('PATCH rejects an empty update (.refine) with 400', async () => {
    const res = await callPatch({});
    expect(res.status).toBe(400);
    expect(updateNoteService).not.toHaveBeenCalled();
  });

  it('PATCH maps a service NotFoundError to 404', async () => {
    const { NotFoundError } = await import('@/server/http/errors');
    updateNoteService.mockRejectedValue(new NotFoundError('note'));
    expect((await callPatch({ body: 'z' })).status).toBe(404);
  });

  it('DELETE soft-deletes and returns ok', async () => {
    const res = await callDelete();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(deleteNoteService).toHaveBeenCalledWith(mockCtx, ID, NID);
  });

  it('DELETE maps a service ForbiddenError to 403', async () => {
    const { ForbiddenError } = await import('@/server/http/errors');
    deleteNoteService.mockRejectedValue(new ForbiddenError('forbidden'));
    expect((await callDelete()).status).toBe(403);
  });
});
