import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mockLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() };
const mockCtx = { requestId: 'test-request-id', ip: '127.0.0.1', prisma: {}, redis: {}, logger: mockLogger };

vi.mock('@/server/http/context', () => ({
  buildContext: vi.fn(() => mockCtx),
  extractIp: vi.fn(() => '127.0.0.1'),
}));

const claimsRef: { roles: string[] } = { roles: ['super_admin'] };
vi.mock('@/server/http/with-auth', () => {
  const requireAuth = vi.fn(async (_req?: unknown) => ({
    sub: 'user-1', email: 'staff@example.com', roles: claimsRef.roles, officeIds: ['office-1'],
  }));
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

const prisma = {
  retention_policy: { findUnique: vi.fn(), update: vi.fn(), delete: vi.fn() },
};
vi.mock('@/server/prisma', () => ({ prisma }));

const ID = '11111111-1111-1111-1111-111111111111';
const params = Promise.resolve({ id: ID });

async function callPatch(body: unknown): Promise<Response> {
  const { PATCH } = await import('./route');
  const req = new NextRequest(`http://localhost/api/admin/retention/${ID}`, {
    method: 'PATCH', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return PATCH(req, { params });
}
async function callDelete(): Promise<Response> {
  const { DELETE } = await import('./route');
  return DELETE(new NextRequest(`http://localhost/api/admin/retention/${ID}`, { method: 'DELETE' }), { params });
}

describe('/api/admin/retention/[id]', () => {
  beforeEach(() => {
    claimsRef.roles = ['super_admin'];
    prisma.retention_policy.findUnique.mockReset();
    prisma.retention_policy.update.mockReset();
    prisma.retention_policy.delete.mockReset();
  });

  it('PATCH updates an existing policy (200)', async () => {
    prisma.retention_policy.findUnique.mockResolvedValue({ id: ID });
    prisma.retention_policy.update.mockResolvedValue({ id: ID, days: 60 });
    const res = await callPatch({ days: 60 });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ id: ID, days: 60 });
    expect(prisma.retention_policy.update).toHaveBeenCalledWith(
      expect.objectContaining({ where: { id: ID }, data: expect.objectContaining({ days: 60 }) }),
    );
  });

  it('PATCH returns 404 when the policy is missing', async () => {
    prisma.retention_policy.findUnique.mockResolvedValue(null);
    const res = await callPatch({ days: 60 });
    expect(res.status).toBe(404);
    expect(prisma.retention_policy.update).not.toHaveBeenCalled();
  });

  it('PATCH rejects a non-positive days with 400', async () => {
    const res = await callPatch({ days: 0 });
    expect(res.status).toBe(400);
    expect(prisma.retention_policy.findUnique).not.toHaveBeenCalled();
  });

  it('PATCH requires super_admin → 403 for admin', async () => {
    claimsRef.roles = ['admin'];
    const res = await callPatch({ days: 60 });
    expect(res.status).toBe(403);
  });

  it('DELETE removes the policy (200)', async () => {
    prisma.retention_policy.findUnique.mockResolvedValue({ id: ID });
    prisma.retention_policy.delete.mockResolvedValue({ id: ID });
    const res = await callDelete();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ deleted: true });
  });

  it('DELETE returns 404 when missing', async () => {
    prisma.retention_policy.findUnique.mockResolvedValue(null);
    const res = await callDelete();
    expect(res.status).toBe(404);
    expect(prisma.retention_policy.delete).not.toHaveBeenCalled();
  });
});
