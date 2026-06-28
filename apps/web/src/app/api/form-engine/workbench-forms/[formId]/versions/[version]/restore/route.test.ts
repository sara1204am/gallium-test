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

const restoreFormVersion = vi.fn();
vi.mock('@/server/services/form-engine/authoring.service', () => ({
  restoreFormVersion: (...a: unknown[]) => restoreFormVersion(...a),
}));

const FORM_ID = 'form-1';
function callPost(version: string): Promise<Response> {
  const params = Promise.resolve({ formId: FORM_ID, version });
  return import('./route').then(({ POST }) =>
    POST(new NextRequest(`http://localhost/api/form-engine/workbench-forms/${FORM_ID}/versions/${version}/restore`, { method: 'POST' }), { params }),
  );
}

describe('POST /api/form-engine/workbench-forms/[formId]/versions/[version]/restore', () => {
  beforeEach(() => {
    enforce.mockReset().mockResolvedValue(true);
    restoreFormVersion.mockReset();
  });

  it('restores the version, coercing the param to a number (200)', async () => {
    restoreFormVersion.mockResolvedValue({ newVersion: 5 });
    const res = await callPost('4');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ newVersion: 5, formId: FORM_ID });
    expect(restoreFormVersion).toHaveBeenCalledWith(mockCtx, FORM_ID, 4, 'user-1');
  });

  it('rejects a non-positive version param with 400', async () => {
    const res = await callPost('0');
    expect(res.status).toBe(400);
    expect(restoreFormVersion).not.toHaveBeenCalled();
  });

  it('returns 403 when Casbin denies authoring', async () => {
    enforce.mockResolvedValueOnce(false);
    expect((await callPost('4')).status).toBe(403);
    expect(restoreFormVersion).not.toHaveBeenCalled();
  });
});
