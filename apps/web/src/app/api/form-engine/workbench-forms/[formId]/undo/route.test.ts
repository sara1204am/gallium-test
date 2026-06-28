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

const enforce = vi.fn();
vi.mock('@/server/auth/acl', () => ({ enforce: (...a: unknown[]) => enforce(...a) }));

const undoFormEdit = vi.fn();
vi.mock('@/server/services/form-engine/authoring.service', () => ({
  undoFormEdit: (...a: unknown[]) => undoFormEdit(...a),
}));

const FORM_ID = 'form-1';
const params = Promise.resolve({ formId: FORM_ID });
async function callPost(): Promise<Response> {
  const { POST } = await import('./route');
  return POST(new NextRequest(`http://localhost/api/form-engine/workbench-forms/${FORM_ID}/undo`, { method: 'POST' }), { params });
}

describe('POST /api/form-engine/workbench-forms/[formId]/undo', () => {
  beforeEach(() => {
    enforce.mockReset().mockResolvedValue(true);
    undoFormEdit.mockReset();
  });

  it('undoes the last edit (200)', async () => {
    undoFormEdit.mockResolvedValue({ id: 'log-1' });
    const res = await callPost();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, undone: true, entry: { id: 'log-1' } });
    expect(undoFormEdit).toHaveBeenCalledWith(mockCtx, FORM_ID, 'user-1');
  });

  it('reports undone:false when there is nothing to undo', async () => {
    undoFormEdit.mockResolvedValue(null);
    expect(await (await callPost()).json()).toEqual({ ok: true, undone: false, entry: null });
  });

  it('returns 403 when Casbin denies authoring', async () => {
    enforce.mockResolvedValueOnce(false);
    expect((await callPost()).status).toBe(403);
    expect(undoFormEdit).not.toHaveBeenCalled();
  });
});
