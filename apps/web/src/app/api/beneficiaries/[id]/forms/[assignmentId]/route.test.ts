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

const markCompleted = vi.fn();
const deleteAssignment = vi.fn();
vi.mock('@/server/services/beneficiary-form.service', () => ({
  markCompleted: (...a: unknown[]) => markCompleted(...a),
  deleteAssignment: (...a: unknown[]) => deleteAssignment(...a),
}));

const ID = '11111111-1111-1111-1111-111111111111';
const AID = '22222222-2222-2222-2222-222222222222';
const params = Promise.resolve({ id: ID, assignmentId: AID });

async function callPatch(body: unknown): Promise<Response> {
  const { PATCH } = await import('./route');
  const req = new NextRequest(`http://localhost/api/beneficiaries/${ID}/forms/${AID}`, {
    method: 'PATCH', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return PATCH(req, { params });
}
async function callDelete(): Promise<Response> {
  const { DELETE } = await import('./route');
  return DELETE(new NextRequest(`http://localhost/api/beneficiaries/${ID}/forms/${AID}`, { method: 'DELETE' }), { params });
}

describe('PATCH/DELETE /api/beneficiaries/[id]/forms/[assignmentId]', () => {
  beforeEach(() => {
    enforce.mockReset().mockResolvedValue(true);
    markCompleted.mockReset().mockResolvedValue(undefined);
    deleteAssignment.mockReset().mockResolvedValue(undefined);
  });

  it('PATCH marks completed and returns 200', async () => {
    const res = await callPatch({ status: 'completed' });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(markCompleted).toHaveBeenCalledWith(mockCtx, AID);
  });

  it('PATCH rejects an invalid status with 400', async () => {
    const res = await callPatch({ status: 'pending' });
    expect(res.status).toBe(400);
    expect(markCompleted).not.toHaveBeenCalled();
  });

  it('PATCH returns 403 when ACL denies', async () => {
    enforce.mockResolvedValue(false);
    const res = await callPatch({ status: 'completed' });
    expect(res.status).toBe(403);
    expect(markCompleted).not.toHaveBeenCalled();
  });

  it('DELETE unassigns and returns 200', async () => {
    const res = await callDelete();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(deleteAssignment).toHaveBeenCalledWith(mockCtx, AID);
  });

  it('DELETE maps a service NotFoundError to 404', async () => {
    const { NotFoundError } = await import('@/server/http/errors');
    deleteAssignment.mockRejectedValue(new NotFoundError('assignment'));
    expect((await callDelete()).status).toBe(404);
  });
});
