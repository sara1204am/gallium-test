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

vi.mock('@/server/auth/office-scope', () => ({
  resolveOfficeScope: vi.fn(async () => ({ kind: 'all' })),
  narrowOfficeScope: vi.fn(() => ['office-1']),
}));

const svc = { listMyTemplates: vi.fn(), listOfficeSharedTemplates: vi.fn(), createTemplate: vi.fn() };
vi.mock('@/server/services/data-import-template.service', () => ({
  listMyTemplates: (...a: unknown[]) => svc.listMyTemplates(...a),
  listOfficeSharedTemplates: (...a: unknown[]) => svc.listOfficeSharedTemplates(...a),
  createTemplate: (...a: unknown[]) => svc.createTemplate(...a),
}));

async function callGet(): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest('http://localhost/api/admin/import/templates'), { params: Promise.resolve({}) });
}
async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest('http://localhost/api/admin/import/templates', {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req, { params: Promise.resolve({}) });
}

describe('/api/admin/import/templates', () => {
  beforeEach(() => {
    enforce.mockReset().mockResolvedValue(true);
    for (const fn of Object.values(svc)) fn.mockReset();
  });

  it('GET merges own + office-shared templates (200)', async () => {
    svc.listMyTemplates.mockResolvedValue([{ id: 'mine' }]);
    svc.listOfficeSharedTemplates.mockResolvedValue([{ id: 'shared' }]);
    const res = await callGet();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ templates: [{ id: 'mine' }, { id: 'shared' }] });
    expect(svc.listMyTemplates).toHaveBeenCalledWith(mockCtx, 'user-1');
  });

  it('GET returns 403 when the ACL denies template read', async () => {
    enforce.mockResolvedValue(false);
    const res = await callGet();
    expect(res.status).toBe(403);
    expect(svc.listMyTemplates).not.toHaveBeenCalled();
  });

  it('POST creates a template (201) with parsed input', async () => {
    svc.createTemplate.mockResolvedValue({ id: 't1' });
    const res = await callPost({ name: 'T', entityType: 'beneficiary' });
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ id: 't1' });
    expect(svc.createTemplate).toHaveBeenCalledWith(
      mockCtx, 'user-1',
      expect.objectContaining({ name: 'T', entityType: 'beneficiary', level: 'SINGLE' }),
    );
  });

  it('POST rejects an invalid body with 400', async () => {
    const res = await callPost({ entityType: 'beneficiary' });
    expect(res.status).toBe(400);
    expect(svc.createTemplate).not.toHaveBeenCalled();
  });

  it('POST returns 403 when the ACL denies write for the entity type', async () => {
    enforce.mockResolvedValue(false);
    const res = await callPost({ name: 'T', entityType: 'beneficiary' });
    expect(res.status).toBe(403);
    expect(svc.createTemplate).not.toHaveBeenCalled();
  });
});
