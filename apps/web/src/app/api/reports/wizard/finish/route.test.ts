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

const createWizardTemplate = vi.fn();
vi.mock('@/server/services/report-template.service', () => ({
  createWizardTemplate: (...a: unknown[]) => createWizardTemplate(...a),
}));

async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest('http://localhost/api/reports/wizard/finish', {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req, { params: Promise.resolve({}) });
}

describe('POST /api/reports/wizard/finish', () => {
  beforeEach(() => createWizardTemplate.mockReset());

  it('creates the template (201)', async () => {
    createWizardTemplate.mockResolvedValue({ id: 'tpl-1', name: 'My report' });
    const res = await callPost({ name: 'My report' });
    expect(res.status).toBe(201);
    expect(createWizardTemplate).toHaveBeenCalledWith('user-1', expect.objectContaining({ name: 'My report' }));
  });

  it('400 on an invalid body (empty name)', async () => {
    const res = await callPost({ name: '' });
    expect(res.status).toBe(400);
    expect(createWizardTemplate).not.toHaveBeenCalled();
  });
});
