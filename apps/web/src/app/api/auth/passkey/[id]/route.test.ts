import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mockLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() };
const mockCtx = { requestId: 'r', ip: '127.0.0.1', prisma: {}, redis: {}, logger: mockLogger };

vi.mock('@/server/http/context', () => ({
  buildContext: vi.fn(() => mockCtx),
  extractIp: vi.fn(() => '127.0.0.1'),
}));

vi.mock('@/server/http/with-auth', () => {
  const requireAuth = vi.fn().mockResolvedValue({
    sub: 'user-1', email: 'staff@example.com', roles: ['admin'], officeIds: ['o1'],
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

const writeAudit = vi.fn();
vi.mock('@/server/http/audit', () => ({ writeAudit: (...a: unknown[]) => writeAudit(...a) }));

const deletePasskeyForUser = vi.fn();
vi.mock('@/server/services/passkey.service', () => ({
  deletePasskeyForUser: (...a: unknown[]) => deletePasskeyForUser(...a),
}));

const ID = 'passkey-1';
const params = Promise.resolve({ id: ID });

async function callDelete(body: unknown): Promise<Response> {
  const { DELETE } = await import('./route');
  const req = new NextRequest(`http://localhost/api/auth/passkey/${ID}`, {
    method: 'DELETE', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return DELETE(req, { params });
}

describe('DELETE /api/auth/passkey/[id]', () => {
  beforeEach(() => {
    writeAudit.mockReset().mockResolvedValue(undefined);
    deletePasskeyForUser.mockReset().mockResolvedValue(undefined);
  });

  it('deletes the passkey scoped to the user (200)', async () => {
    const res = await callDelete({ currentPassword: 'pw' });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(deletePasskeyForUser).toHaveBeenCalledWith(mockCtx, 'user-1', ID, 'pw');
  });

  it('rejects an invalid body with 400', async () => {
    const res = await callDelete({ currentPassword: '' });
    expect(res.status).toBe(400);
    expect(deletePasskeyForUser).not.toHaveBeenCalled();
  });

  it('maps a service UnauthorizedError (wrong password) to 401', async () => {
    const { UnauthorizedError } = await import('@/server/http/errors');
    deletePasskeyForUser.mockRejectedValueOnce(new UnauthorizedError('wrong_password'));
    expect((await callDelete({ currentPassword: 'pw' })).status).toBe(401);
  });
});
