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

const addPlacement = vi.fn();
const getStandalone = vi.fn();
vi.mock('@/server/services/standalone-forms.service', () => ({
  addPlacement: (...a: unknown[]) => addPlacement(...a),
  getStandalone: (...a: unknown[]) => getStandalone(...a),
}));

const ID = 'sf-1';
const params = Promise.resolve({ id: ID });

async function callGet(): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest(`http://localhost/api/admin/standalone-forms/${ID}`), { params });
}
async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest(`http://localhost/api/admin/standalone-forms/${ID}`, {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req, { params });
}

describe('GET/POST /api/admin/standalone-forms/[id]', () => {
  beforeEach(() => {
    addPlacement.mockReset();
    getStandalone.mockReset();
  });

  it('GET returns the standalone detail (200) scoped by roles + id', async () => {
    getStandalone.mockResolvedValue({ id: ID });
    const res = await callGet();
    expect(res.status).toBe(200);
    expect(getStandalone).toHaveBeenCalledWith(mockCtx, ['admin'], ID);
  });

  it('GET maps a service NotFoundError to 404', async () => {
    const { NotFoundError } = await import('@/server/http/errors');
    getStandalone.mockRejectedValue(new NotFoundError('standalone'));
    expect((await callGet()).status).toBe(404);
  });

  it('POST adds a placement and returns 201 with parsed input', async () => {
    addPlacement.mockResolvedValue({ id: 'p1' });
    const res = await callPost({ kind: 'inline', target: 'home' });
    expect(res.status).toBe(201);
    expect(addPlacement).toHaveBeenCalledWith(
      mockCtx,
      ['admin'],
      ID,
      expect.objectContaining({ kind: 'inline', target: 'home' }),
    );
  });

  it('POST rejects an invalid placement kind with 400', async () => {
    const res = await callPost({ kind: 'nope', target: 'home' });
    expect(res.status).toBe(400);
    expect(addPlacement).not.toHaveBeenCalled();
  });
});
