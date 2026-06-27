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

const getById = vi.fn();
const update = vi.fn();
const del = vi.fn();
vi.mock('@/server/services/translations/keys.service', () => ({
  KeysService: class {
    getById = (...a: unknown[]) => getById(...a);
    update = (...a: unknown[]) => update(...a);
    delete = (...a: unknown[]) => del(...a);
  },
}));

const ID = 'key-1';
const params = Promise.resolve({ id: ID });

async function callGet(): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest(`http://localhost/api/translations/keys/${ID}`), { params });
}
async function callPut(body: unknown, headers: Record<string, string> = {}): Promise<Response> {
  const { PUT } = await import('./route');
  const req = new NextRequest(`http://localhost/api/translations/keys/${ID}`, {
    method: 'PUT', body: JSON.stringify(body), headers: { 'content-type': 'application/json', ...headers },
  });
  return PUT(req, { params });
}
async function callDelete(): Promise<Response> {
  const { DELETE } = await import('./route');
  return DELETE(new NextRequest(`http://localhost/api/translations/keys/${ID}`, { method: 'DELETE' }), { params });
}

describe('/api/translations/keys/[id]', () => {
  beforeEach(() => {
    getById.mockReset();
    update.mockReset();
    del.mockReset();
  });

  it('GET fetches one key (200)', async () => {
    getById.mockResolvedValue({ id: ID, keyPath: 'a.b' });
    const res = await callGet();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ id: ID, keyPath: 'a.b' });
    expect(getById).toHaveBeenCalledWith(ID);
  });

  it('GET maps a service NotFoundError to 404', async () => {
    const { NotFoundError } = await import('@/server/http/errors');
    getById.mockRejectedValue(new NotFoundError('key'));
    expect((await callGet()).status).toBe(404);
  });

  it('PUT updates and forwards the If-Match token (200)', async () => {
    update.mockResolvedValue({ id: ID, description: 'd' });
    const res = await callPut({ description: 'd' }, { 'if-match': '2026-01-01T00:00:00.000Z' });
    expect(res.status).toBe(200);
    expect(update).toHaveBeenCalledWith(
      ID, { description: 'd' }, { expectedUpdatedAt: '2026-01-01T00:00:00.000Z' },
    );
  });

  it('PUT rejects an unknown field (.strict) with 400', async () => {
    const res = await callPut({ bogus: true });
    expect(res.status).toBe(400);
    expect(update).not.toHaveBeenCalled();
  });

  it('PUT maps a service ConflictError to 409 (optimistic lock)', async () => {
    const { ConflictError } = await import('@/server/http/errors');
    update.mockRejectedValue(new ConflictError('stale'));
    const res = await callPut({ description: 'd' });
    expect(res.status).toBe(409);
  });

  it('DELETE removes the key (200)', async () => {
    del.mockResolvedValue(undefined);
    const res = await callDelete();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(del).toHaveBeenCalledWith(ID);
  });
});
