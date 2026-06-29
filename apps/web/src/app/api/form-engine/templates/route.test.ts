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

const listTemplates = vi.fn();
const createTemplate = vi.fn();
const seedWorkbenchFromTemplate = vi.fn();
vi.mock('@/server/services/form-engine/templates.service', () => ({
  listTemplates: (...a: unknown[]) => listTemplates(...a),
  createTemplate: (...a: unknown[]) => createTemplate(...a),
  seedWorkbenchFromTemplate: (...a: unknown[]) => seedWorkbenchFromTemplate(...a),
}));

const resolveSingletonProjectId = vi.fn();
vi.mock('@/server/services/form-engine/authoring.service', () => ({
  resolveSingletonProjectId: (...a: unknown[]) => resolveSingletonProjectId(...a),
}));

async function callGet(): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest('http://localhost/api/form-engine/templates'), { params: Promise.resolve({}) });
}
async function callPost(body: unknown, qs = ''): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest(`http://localhost/api/form-engine/templates${qs}`, {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req, { params: Promise.resolve({}) });
}

const goodTemplate = { name: 'My Template', slug: 'my-template' };

describe('GET/POST /api/form-engine/templates', () => {
  beforeEach(() => {
    enforce.mockReset().mockResolvedValue(true);
    listTemplates.mockReset().mockResolvedValue([{ id: 't1' }]);
    createTemplate.mockReset().mockResolvedValue({ id: 't9', slug: 'my-template' });
    seedWorkbenchFromTemplate.mockReset().mockResolvedValue({ id: 'wf-1' });
    resolveSingletonProjectId.mockReset().mockResolvedValue('proj-1');
  });

  it('GET lists templates (200)', async () => {
    const res = await callGet();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ items: [{ id: 't1' }] });
    expect(enforce).toHaveBeenCalledWith(['admin'], 'form-engine', 'read');
  });

  it('POST creates a template (201) and calls the service with parsed input', async () => {
    const res = await callPost(goodTemplate);
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ id: 't9', slug: 'my-template' });
    expect(createTemplate).toHaveBeenCalledWith(
      mockCtx, 'user-1',
      expect.objectContaining({ name: 'My Template', slug: 'my-template' }),
    );
  });

  it('POST rejects an invalid slug with 400', async () => {
    const res = await callPost({ name: 'X', slug: 'NOT VALID' });
    expect(res.status).toBe(400);
    expect(createTemplate).not.toHaveBeenCalled();
  });

  it('POST returns 403 when template-write Casbin denies', async () => {
    enforce.mockResolvedValue(false);
    const res = await callPost(goodTemplate);
    expect(res.status).toBe(403);
    expect(createTemplate).not.toHaveBeenCalled();
  });

  it('POST?seed=1 clones a template into a workbench form', async () => {
    const res = await callPost({}, '?seed=1&templateId=tpl-a');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ id: 'wf-1' });
    expect(seedWorkbenchFromTemplate).toHaveBeenCalledWith(
      mockCtx, 'tpl-a', { projectId: 'proj-1', componentId: null },
    );
  });

  it('POST?seed=1 returns 400 when no singleton project exists', async () => {
    resolveSingletonProjectId.mockResolvedValue(null);
    const res = await callPost({}, '?seed=1&templateId=tpl-a');
    expect(res.status).toBe(400);
    expect(seedWorkbenchFromTemplate).not.toHaveBeenCalled();
  });
});
