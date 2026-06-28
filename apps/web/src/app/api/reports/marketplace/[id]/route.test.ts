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

const importReportTemplate = vi.fn();
const unpublishReportTemplate = vi.fn();
vi.mock('@/server/services/report-marketplace.service', () => ({
  importReportTemplate: (...a: unknown[]) => importReportTemplate(...a),
  unpublishReportTemplate: (...a: unknown[]) => unpublishReportTemplate(...a),
}));

const ID = 'tpl-1';
const params = Promise.resolve({ id: ID });
async function callPatch(body: unknown): Promise<Response> {
  const { PATCH } = await import('./route');
  const req = new NextRequest(`http://localhost/api/reports/marketplace/${ID}`, {
    method: 'PATCH', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return PATCH(req, { params });
}

describe('PATCH /api/reports/marketplace/[id]', () => {
  beforeEach(() => {
    importReportTemplate.mockReset();
    unpublishReportTemplate.mockReset();
  });

  it('imports a template (201)', async () => {
    importReportTemplate.mockResolvedValue({ id: 'new-tpl' });
    const res = await callPatch({ action: 'import' });
    expect(res.status).toBe(201);
    expect(importReportTemplate).toHaveBeenCalledWith(ID, { userId: 'user-1', roles: ['admin'] });
    expect(unpublishReportTemplate).not.toHaveBeenCalled();
  });

  it('unpublishes a template (200)', async () => {
    unpublishReportTemplate.mockResolvedValue({ ok: true });
    const res = await callPatch({ action: 'unpublish' });
    expect(res.status).toBe(200);
    expect(unpublishReportTemplate).toHaveBeenCalledWith(ID, { userId: 'user-1', roles: ['admin'] });
  });

  it('rejects an unknown action with 400', async () => {
    const res = await callPatch({ action: 'delete' });
    expect(res.status).toBe(400);
    expect(importReportTemplate).not.toHaveBeenCalled();
  });
});
