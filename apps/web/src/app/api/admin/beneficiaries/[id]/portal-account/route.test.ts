import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import type { RequestContext } from '@/server/http/context';

const mockLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() };
const mockCtx = { requestId: 'test-request-id', ip: '127.0.0.1', prisma: {}, redis: {}, logger: mockLogger } as unknown as RequestContext;

vi.mock('@/server/http/context', () => ({
  buildContext: vi.fn(() => mockCtx),
  extractIp: vi.fn(() => '127.0.0.1'),
}));

const claims = { sub: 'user-1', email: 'staff@example.com', roles: ['admin'], officeIds: ['office-1'] };
vi.mock('@/server/http/with-auth', () => {
  // biome-ignore lint/suspicious/noExplicitAny: test harness passthrough.
  const withAuth = (handler: any) => async (req: any, routeCtx?: any) => {
    const { fromHttpError } = await import('@/server/http/response');
    const { HttpError, ValidationError } = await import('@/server/http/errors');
    const { ZodError } = await import('zod');
    try {
      const params = routeCtx?.params ? await routeCtx.params : {};
      return await handler({ req, ctx: mockCtx, claims, params });
    } catch (e) {
      if (e instanceof ZodError) return fromHttpError(new ValidationError(e.flatten()));
      if (e instanceof HttpError) return fromHttpError(e);
      return Response.json({ error: { code: 'internal' } }, { status: 500 });
    }
  };
  return { withAuth };
});

const getPortalAccountStatus = vi.fn();
const createPortalAccount = vi.fn();
const lockPortalAccount = vi.fn();
const unlockPortalAccount = vi.fn();
vi.mock('@/server/services/portal-staff.service', () => ({
  getPortalAccountStatus: (...a: unknown[]) => getPortalAccountStatus(...a),
  createPortalAccount: (...a: unknown[]) => createPortalAccount(...a),
  lockPortalAccount: (...a: unknown[]) => lockPortalAccount(...a),
  unlockPortalAccount: (...a: unknown[]) => unlockPortalAccount(...a),
}));

const ID = 'benef-1';
const params = Promise.resolve({ id: ID });

async function call(method: 'GET' | 'POST' | 'DELETE' | 'PATCH', body?: unknown): Promise<Response> {
  const mod = await import('./route');
  const init: { method: string; body?: string; headers?: Record<string, string> } = { method };
  if (body !== undefined) {
    init.body = JSON.stringify(body);
    init.headers = { 'content-type': 'application/json' };
  }
  const req = new NextRequest(`http://localhost/api/admin/beneficiaries/${ID}/portal-account`, init);
  return (mod[method] as (r: NextRequest, c: { params: typeof params }) => Promise<Response>)(req, { params });
}

describe('/api/admin/beneficiaries/[id]/portal-account', () => {
  beforeEach(() => {
    getPortalAccountStatus.mockReset();
    createPortalAccount.mockReset();
    lockPortalAccount.mockReset();
    unlockPortalAccount.mockReset();
  });

  it('GET returns status (200) scoped by id', async () => {
    getPortalAccountStatus.mockResolvedValue({ exists: true });
    const res = await call('GET');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ exists: true });
    expect(getPortalAccountStatus).toHaveBeenCalledWith(mockCtx, ID);
  });

  it('POST creates the account (201) with parsed username/email (id from URL)', async () => {
    createPortalAccount.mockResolvedValue(undefined);
    const res = await call('POST', { username: 'ada_lovelace', sendCredentialsTo: 'ada@example.com' });
    expect(res.status).toBe(201);
    expect(createPortalAccount).toHaveBeenCalledWith(mockCtx, ID, {
      username: 'ada_lovelace', sendCredentialsTo: 'ada@example.com',
    });
  });

  it('POST → 400 when the body fails schema (bad email)', async () => {
    const res = await call('POST', { username: 'ada_lovelace', sendCredentialsTo: 'not-an-email' });
    expect(res.status).toBe(400);
    expect(createPortalAccount).not.toHaveBeenCalled();
  });

  it('POST maps a ConflictError to 409 (username taken)', async () => {
    const { ConflictError } = await import('@/server/http/errors');
    createPortalAccount.mockRejectedValue(new ConflictError('username_taken'));
    const res = await call('POST', { username: 'ada_lovelace', sendCredentialsTo: 'ada@example.com' });
    expect(res.status).toBe(409);
  });

  it('DELETE locks the account (200)', async () => {
    lockPortalAccount.mockResolvedValue(undefined);
    const res = await call('DELETE');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(lockPortalAccount).toHaveBeenCalledWith(mockCtx, ID);
  });

  it('PATCH unlocks the account (200)', async () => {
    unlockPortalAccount.mockResolvedValue(undefined);
    const res = await call('PATCH');
    expect(res.status).toBe(200);
    expect(unlockPortalAccount).toHaveBeenCalledWith(mockCtx, ID);
  });
});
