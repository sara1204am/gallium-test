import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import type { RequestContext } from '@/server/http/context';

const mockLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() };
const prisma = {
  data_import_template: { update: vi.fn() },
};
const mockCtx = {
  requestId: 'test-request-id', ip: '127.0.0.1', prisma, redis: {}, logger: mockLogger,
} as unknown as RequestContext;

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

const getTemplate = vi.fn();
const deleteTemplate = vi.fn();
vi.mock('@/server/services/data-import-template.service', () => ({
  getTemplate: (...a: unknown[]) => getTemplate(...a),
  deleteTemplate: (...a: unknown[]) => deleteTemplate(...a),
}));

const ID = 'tpl-1';
const params = Promise.resolve({ id: ID });

async function callGet(): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest(`http://localhost/api/admin/import/templates/${ID}`), { params });
}
async function callPatch(body: unknown): Promise<Response> {
  const { PATCH } = await import('./route');
  const req = new NextRequest(`http://localhost/api/admin/import/templates/${ID}`, {
    method: 'PATCH', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return PATCH(req, { params });
}
async function callDelete(): Promise<Response> {
  const { DELETE } = await import('./route');
  return DELETE(new NextRequest(`http://localhost/api/admin/import/templates/${ID}`, { method: 'DELETE' }), { params });
}

describe('GET/PATCH/DELETE /api/admin/import/templates/[id]', () => {
  beforeEach(() => {
    enforce.mockReset().mockResolvedValue(true);
    getTemplate.mockReset().mockResolvedValue({ id: ID, ownerId: 'user-1', isSharedWithOffice: false });
    deleteTemplate.mockReset().mockResolvedValue(undefined);
    prisma.data_import_template.update.mockReset().mockResolvedValue({ id: ID, name: 'Updated' });
  });

  it('GET returns the owned template (200)', async () => {
    const res = await callGet();
    expect(res.status).toBe(200);
    expect(await res.json()).toMatchObject({ id: ID });
    expect(getTemplate).toHaveBeenCalledWith(mockCtx, ID);
  });

  it('GET returns 403 when neither owner nor shared', async () => {
    getTemplate.mockResolvedValue({ id: ID, ownerId: 'other', isSharedWithOffice: false });
    expect((await callGet()).status).toBe(403);
  });

  it('GET maps a service NotFoundError to 404', async () => {
    const { NotFoundError } = await import('@/server/http/errors');
    getTemplate.mockRejectedValue(new NotFoundError('template'));
    expect((await callGet()).status).toBe(404);
  });

  it('PATCH updates an owned template (200)', async () => {
    const res = await callPatch({ name: 'Updated' });
    expect(res.status).toBe(200);
    expect(prisma.data_import_template.update).toHaveBeenCalledWith({
      where: { id: ID }, data: expect.objectContaining({ name: 'Updated' }),
    });
  });

  it('PATCH rejects an empty body with 400 (refine: at least one field)', async () => {
    const res = await callPatch({});
    expect(res.status).toBe(400);
    expect(prisma.data_import_template.update).not.toHaveBeenCalled();
  });

  it('PATCH returns 403 when not the owner', async () => {
    getTemplate.mockResolvedValue({ id: ID, ownerId: 'other', isSharedWithOffice: true });
    expect((await callPatch({ name: 'X' })).status).toBe(403);
    expect(prisma.data_import_template.update).not.toHaveBeenCalled();
  });

  it('DELETE removes the template and returns ok', async () => {
    const res = await callDelete();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ id: ID, deleted: true });
    expect(deleteTemplate).toHaveBeenCalledWith(mockCtx, ID, 'user-1', ['admin']);
  });

  it('DELETE maps a service ForbiddenError to 403', async () => {
    const { ForbiddenError } = await import('@/server/http/errors');
    deleteTemplate.mockRejectedValue(new ForbiddenError('not_owner'));
    expect((await callDelete()).status).toBe(403);
  });
});
