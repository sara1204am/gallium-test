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
  retention_policy: { findMany: vi.fn(), create: vi.fn() },
  retention_audit_log: { findFirst: vi.fn() },
};
vi.mock('@/server/prisma', () => ({ prisma }));

async function callGet(): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest('http://localhost/api/admin/retention'), { params: Promise.resolve({}) });
}
async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest('http://localhost/api/admin/retention', {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req, { params: Promise.resolve({}) });
}

describe('/api/admin/retention', () => {
  beforeEach(() => {
    claimsRef.roles = ['super_admin'];
    prisma.retention_policy.findMany.mockReset();
    prisma.retention_policy.create.mockReset();
    prisma.retention_audit_log.findFirst.mockReset();
  });

  it('GET lists policies with last-run info (200)', async () => {
    prisma.retention_policy.findMany.mockResolvedValue([{ id: 'p1' }]);
    prisma.retention_audit_log.findFirst.mockResolvedValue({ id: 'r1' });
    const res = await callGet();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body.policies).toEqual([{ id: 'p1', lastRun: { id: 'r1' } }]);
    expect(body.supportedModels).toContain('comms_log');
  });

  it('GET returns 403 for a non-admin role', async () => {
    claimsRef.roles = ['viewer'];
    const res = await callGet();
    expect(res.status).toBe(403);
    expect(prisma.retention_policy.findMany).not.toHaveBeenCalled();
  });

  it('POST creates a policy and returns 201', async () => {
    prisma.retention_policy.create.mockResolvedValue({ id: 'p9' });
    const res = await callPost({ model: 'comms_log', label: 'Comms', days: 30 });
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ id: 'p9' });
    expect(prisma.retention_policy.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ model: 'comms_log', createdBy: 'user-1' }) }),
    );
  });

  it('POST rejects an invalid model with 400', async () => {
    const res = await callPost({ model: 'not_a_model', label: 'x', days: 30 });
    expect(res.status).toBe(400);
    expect(prisma.retention_policy.create).not.toHaveBeenCalled();
  });

  it('POST requires super_admin → 403 for admin', async () => {
    claimsRef.roles = ['admin'];
    const res = await callPost({ model: 'comms_log', label: 'x', days: 30 });
    expect(res.status).toBe(403);
    expect(prisma.retention_policy.create).not.toHaveBeenCalled();
  });
});
