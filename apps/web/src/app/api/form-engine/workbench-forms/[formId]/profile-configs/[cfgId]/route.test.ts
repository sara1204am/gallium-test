import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import type { RequestContext } from '@/server/http/context';

// ── prisma stub ([cfgId] route updates/deletes directly) ─────────────────────
const update = vi.fn();
const del = vi.fn();
const mockPrisma = {
  form_profile_config: {
    update: (...a: unknown[]) => update(...a),
    delete: (...a: unknown[]) => del(...a),
  },
};

const mockLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() };
const mockCtx = { requestId: 'test-request-id', ip: '127.0.0.1', prisma: mockPrisma, redis: {}, logger: mockLogger } as unknown as RequestContext;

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

// assertAdminAccess calls enforce('form-engine:profile-config', 'admin') directly.
const enforce = vi.fn().mockResolvedValue(true);
vi.mock('@/server/auth/acl', () => ({ enforce: (...a: unknown[]) => enforce(...a) }));

const FORM_ID = 'form-1';
const CFG_ID = 'pc-1';
const params = Promise.resolve({ formId: FORM_ID, cfgId: CFG_ID });

async function callPut(body: unknown): Promise<Response> {
  const { PUT } = await import('./route');
  const req = new NextRequest(`http://localhost/api/form-engine/workbench-forms/${FORM_ID}/profile-configs/${CFG_ID}`, {
    method: 'PUT', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return PUT(req, { params });
}
async function callDelete(): Promise<Response> {
  const { DELETE } = await import('./route');
  return DELETE(new NextRequest(`http://localhost/api/form-engine/workbench-forms/${FORM_ID}/profile-configs/${CFG_ID}`, { method: 'DELETE' }), { params });
}

describe('PUT/DELETE /api/form-engine/workbench-forms/[formId]/profile-configs/[cfgId]', () => {
  beforeEach(() => {
    update.mockReset();
    del.mockReset();
    enforce.mockReset().mockResolvedValue(true);
  });

  it('PUT updates the config (200) with only present keys', async () => {
    update.mockResolvedValue({ id: CFG_ID, priority: 5 });
    const res = await callPut({ priority: 5 });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ config: { id: CFG_ID, priority: 5 } });
    expect(update).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: CFG_ID },
      data: expect.objectContaining({ priority: 5 }),
    }));
  });

  it('PUT rejects an invalid priority (non-number) with 400', async () => {
    const res = await callPut({ priority: 'high' });
    expect(res.status).toBe(400);
    expect(update).not.toHaveBeenCalled();
  });

  it('PUT returns 403 when Casbin denies admin access', async () => {
    enforce.mockResolvedValue(false);
    expect((await callPut({ priority: 5 })).status).toBe(403);
    expect(update).not.toHaveBeenCalled();
  });

  it('DELETE removes the config and returns success', async () => {
    del.mockResolvedValue({ id: CFG_ID });
    const res = await callDelete();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ success: true });
    expect(del).toHaveBeenCalledWith({ where: { id: CFG_ID } });
  });

  it('DELETE returns 403 when Casbin denies admin access', async () => {
    enforce.mockResolvedValue(false);
    expect((await callDelete()).status).toBe(403);
    expect(del).not.toHaveBeenCalled();
  });
});
