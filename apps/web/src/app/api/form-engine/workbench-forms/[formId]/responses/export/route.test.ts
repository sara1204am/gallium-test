import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mockLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() };
const mockCtx = { requestId: 'r', ip: '127.0.0.1', prisma: {}, redis: {}, user: { id: 'user-1' }, logger: mockLogger };

vi.mock('@/server/http/context', () => ({ buildContext: vi.fn(() => mockCtx), extractIp: vi.fn(() => '127.0.0.1') }));
vi.mock('@/server/http/with-auth', () => {
  const claims = { sub: 'user-1', email: 'staff@example.com', roles: ['admin'], officeIds: ['o1'] };
  // biome-ignore lint/suspicious/noExplicitAny: test passthrough.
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

const enforce = vi.fn();
vi.mock('@/server/auth/acl', () => ({ enforce: (...a: unknown[]) => enforce(...a) }));

const exportFormResponses = vi.fn();
vi.mock('@/server/services/form-engine/export.service', () => ({
  exportFormResponses: (...a: unknown[]) => exportFormResponses(...a),
}));

const ID = 'form-1';
const params = Promise.resolve({ formId: ID });
async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest(`http://localhost/api/form-engine/workbench-forms/${ID}/responses/export`, {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req, { params });
}

describe('POST /api/form-engine/workbench-forms/[formId]/responses/export', () => {
  beforeEach(() => {
    enforce.mockReset().mockResolvedValue(true);
    exportFormResponses.mockReset();
  });

  it('enqueues an export (202)', async () => {
    exportFormResponses.mockResolvedValue({ sync: false, jobId: 'j1' });
    const res = await callPost({ format: 'csv' });
    expect(res.status).toBe(202);
    expect(exportFormResponses).toHaveBeenCalledWith(mockCtx, ID, { format: 'csv' });
  });

  it('rejects an invalid format with 400', async () => {
    const res = await callPost({ format: 'pdf' });
    expect(res.status).toBe(400);
    expect(exportFormResponses).not.toHaveBeenCalled();
  });

  it('returns 403 when Casbin denies read', async () => {
    enforce.mockResolvedValue(false);
    expect((await callPost({ format: 'csv' })).status).toBe(403);
  });
});
