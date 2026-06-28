import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

// ── harness mocks (mirrors app/api/**/route.test.ts) ──────────────────────────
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

const listItemsService = vi.fn();
const createItemService = vi.fn();
vi.mock('@/server/services/catalog.service', () => ({
  listItemsService: (...a: unknown[]) => listItemsService(...a),
  createItemService: (...a: unknown[]) => createItemService(...a),
}));

const ID = '11111111-1111-1111-1111-111111111111';
const params = Promise.resolve({ id: ID });

async function callGet(qs = ''): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest(`http://localhost/api/catalogs/${ID}/items${qs}`), { params });
}
async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest(`http://localhost/api/catalogs/${ID}/items`, {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req, { params });
}

describe('GET/POST /api/catalogs/[id]/items', () => {
  beforeEach(() => {
    listItemsService.mockReset();
    createItemService.mockReset();
  });

  it('GET lists items (200) for the catalog', async () => {
    listItemsService.mockResolvedValue([{ id: 'it-1' }]);
    const res = await callGet('?activeOnly=true');
    expect(res.status).toBe(200);
    expect(listItemsService).toHaveBeenCalledWith(mockCtx, ID, expect.objectContaining({ activeOnly: true }));
  });

  it('POST creates an item and returns 201', async () => {
    createItemService.mockResolvedValue({ id: 'it-1', code: 'es' });
    const res = await callPost({ code: 'es', label: 'Spain' });
    expect(res.status).toBe(201);
    expect(createItemService).toHaveBeenCalledWith(mockCtx, ID, expect.objectContaining({ code: 'es' }));
  });

  it('POST rejects a missing code with 400', async () => {
    const res = await callPost({ label: 'Spain' });
    expect(res.status).toBe(400);
    expect(createItemService).not.toHaveBeenCalled();
  });

  it('POST maps a ConflictError to 409', async () => {
    const { ConflictError } = await import('@/server/http/errors');
    createItemService.mockRejectedValue(new ConflictError('code_taken'));
    expect((await callPost({ code: 'es' })).status).toBe(409);
  });
});
