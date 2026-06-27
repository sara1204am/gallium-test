import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import type { RequestContext } from '@/server/http/context';

const mockLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() };
const mockCtx = { requestId: 'test-request-id', ip: '127.0.0.1', prisma: {}, redis: {}, logger: mockLogger } as unknown as RequestContext;

vi.mock('@/server/http/context', () => ({
  buildContext: vi.fn(() => mockCtx),
  extractIp: vi.fn(() => '127.0.0.1'),
}));

vi.mock('@/server/http/with-auth', () => {
  const requireAuth = vi.fn().mockResolvedValue({
    sub: 'user-1', email: 'staff@example.com', roles: ['admin'], officeIds: ['office-1'],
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

const enforce = vi.fn();
vi.mock('@/server/auth/acl', () => ({ enforce: (...a: unknown[]) => enforce(...a) }));

const listWorkbenchForms = vi.fn();
const createWorkbenchFormService = vi.fn();
const bulkDeleteWorkbenchFormsService = vi.fn();
vi.mock('@/server/services/form-engine/authoring.service', () => ({
  listWorkbenchForms: (...a: unknown[]) => listWorkbenchForms(...a),
  createWorkbenchFormService: (...a: unknown[]) => createWorkbenchFormService(...a),
  bulkDeleteWorkbenchFormsService: (...a: unknown[]) => bulkDeleteWorkbenchFormsService(...a),
}));

async function callGet(qs = ''): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest(`http://localhost/api/form-engine/workbench-forms${qs}`), { params: Promise.resolve({}) });
}
async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest('http://localhost/api/form-engine/workbench-forms', {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req, { params: Promise.resolve({}) });
}
async function callDelete(): Promise<Response> {
  const { DELETE } = await import('./route');
  return DELETE(new NextRequest('http://localhost/api/form-engine/workbench-forms', { method: 'DELETE' }), { params: Promise.resolve({}) });
}

describe('GET/POST/DELETE /api/form-engine/workbench-forms', () => {
  beforeEach(() => {
    enforce.mockReset().mockResolvedValue(true);
    listWorkbenchForms.mockReset().mockResolvedValue([{ id: 'wf-1' }]);
    createWorkbenchFormService.mockReset().mockResolvedValue({ id: 'wf-9' });
    bulkDeleteWorkbenchFormsService.mockReset().mockResolvedValue(4);
  });

  it('GET lists forms passing the parsed query filter', async () => {
    const res = await callGet('?componentId=cmp-1');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual([{ id: 'wf-1' }]);
    expect(listWorkbenchForms).toHaveBeenCalledWith(mockCtx, { componentId: 'cmp-1' });
  });

  it('POST creates a form (201) with the parsed input', async () => {
    const res = await callPost({ title: 'New Form' });
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ id: 'wf-9' });
    expect(createWorkbenchFormService).toHaveBeenCalledWith(mockCtx, expect.objectContaining({ title: 'New Form' }));
  });

  it('POST rejects unknown fields (.strict) with 400', async () => {
    const res = await callPost({ bogus: true });
    expect(res.status).toBe(400);
    expect(createWorkbenchFormService).not.toHaveBeenCalled();
  });

  it('POST returns 403 when authoring Casbin denies', async () => {
    enforce.mockResolvedValue(false);
    const res = await callPost({ title: 'X' });
    expect(res.status).toBe(403);
    expect(createWorkbenchFormService).not.toHaveBeenCalled();
  });

  it('DELETE bulk-deletes and returns the count', async () => {
    const res = await callDelete();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true, deleted: 4 });
    expect(bulkDeleteWorkbenchFormsService).toHaveBeenCalledWith(mockCtx);
  });
});
