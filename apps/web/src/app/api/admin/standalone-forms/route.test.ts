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
  // biome-ignore lint/suspicious/noExplicitAny: test harness passthrough mirroring the wrapper's generic signature.
  const withAuth = (handler: any) => async (req: any, routeCtx?: any) => {
    const { fromHttpError } = await import('@/server/http/response');
    const { HttpError, ValidationError } = await import('@/server/http/errors');
    const { ZodError } = await import('zod');
    const claims = { sub: 'user-1', email: 'staff@example.com', roles: ['admin'], officeIds: ['office-1'] };
    try {
      const params = routeCtx?.params ? await routeCtx.params : {};
      return await handler({ req, ctx: mockCtx, claims, params });
    } catch (e) {
      if (e instanceof ZodError) return fromHttpError(new ValidationError(e.flatten()));
      if (e instanceof HttpError) return fromHttpError(e);
      return Response.json({ error: { code: 'internal' } }, { status: 500 });
    }
  };
  return { withAuth, requireAuth: vi.fn() };
});

const createStandalone = vi.fn();
const listPublishableForms = vi.fn();
const listStandalones = vi.fn();
vi.mock('@/server/services/standalone-forms.service', () => ({
  createStandalone: (...a: unknown[]) => createStandalone(...a),
  listPublishableForms: (...a: unknown[]) => listPublishableForms(...a),
  listStandalones: (...a: unknown[]) => listStandalones(...a),
}));

async function callGet(): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest('http://localhost/api/admin/standalone-forms'), { params: Promise.resolve({}) });
}
async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest('http://localhost/api/admin/standalone-forms', {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req, { params: Promise.resolve({}) });
}

describe('GET/POST /api/admin/standalone-forms', () => {
  beforeEach(() => {
    createStandalone.mockReset();
    listPublishableForms.mockReset();
    listStandalones.mockReset();
  });

  it('GET returns standalones + publishable forms (200)', async () => {
    listStandalones.mockResolvedValue([{ id: 's1' }]);
    listPublishableForms.mockResolvedValue([{ id: 'f1' }]);
    const res = await callGet();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ standalones: [{ id: 's1' }], forms: [{ id: 'f1' }] });
    expect(listStandalones).toHaveBeenCalledWith(mockCtx, ['admin']);
  });

  it('POST creates a standalone and returns 201 with parsed input', async () => {
    createStandalone.mockResolvedValue({ id: 's2' });
    const res = await callPost({ formDefinitionId: 'form-1', name: 'Intake' });
    expect(res.status).toBe(201);
    expect(createStandalone).toHaveBeenCalledWith(
      mockCtx,
      ['admin'],
      expect.objectContaining({ formDefinitionId: 'form-1', name: 'Intake' }),
    );
  });

  it('POST rejects a missing formDefinitionId with 400', async () => {
    const res = await callPost({ name: 'Intake' });
    expect(res.status).toBe(400);
    expect(createStandalone).not.toHaveBeenCalled();
  });

  it('POST maps a service ConflictError to 409', async () => {
    const { ConflictError } = await import('@/server/http/errors');
    createStandalone.mockRejectedValue(new ConflictError('slug_taken'));
    expect((await callPost({ formDefinitionId: 'form-1' })).status).toBe(409);
  });
});
