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

const listItems = vi.fn();
const createLinkItem = vi.fn();
vi.mock('@/server/services/library.service', () => ({
  listItems: (...a: unknown[]) => listItems(...a),
  createLinkItem: (...a: unknown[]) => createLinkItem(...a),
}));

async function callGet(qs = ''): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest(`http://localhost/api/library${qs}`), { params: Promise.resolve({}) });
}
async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest('http://localhost/api/library', {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req, { params: Promise.resolve({}) });
}

const validLink = { name: 'Docs', type: 'link', url: 'https://example.com' };

describe('GET/POST /api/library', () => {
  beforeEach(() => {
    listItems.mockReset();
    createLinkItem.mockReset();
  });

  it('GET lists items (200) with the parsed query', async () => {
    listItems.mockResolvedValue({ items: [{ id: 'lib-1' }], nextCursor: null });
    const res = await callGet('?type=link&limit=10');
    expect(res.status).toBe(200);
    expect(listItems).toHaveBeenCalledWith(mockCtx, ['admin'], expect.objectContaining({ type: 'link', limit: 10 }));
  });

  it('GET rejects an invalid type with 400', async () => {
    const res = await callGet('?type=bogus');
    expect(res.status).toBe(400);
    expect(listItems).not.toHaveBeenCalled();
  });

  it('POST creates a link item and returns 201', async () => {
    createLinkItem.mockResolvedValue({ id: 'lib-1', name: 'Docs' });
    const res = await callPost(validLink);
    expect(res.status).toBe(201);
    expect(createLinkItem).toHaveBeenCalledWith(mockCtx, ['admin'], 'user-1', expect.objectContaining({ name: 'Docs' }));
  });

  it('POST rejects an invalid url with 400', async () => {
    const res = await callPost({ ...validLink, url: 'not-a-url' });
    expect(res.status).toBe(400);
    expect(createLinkItem).not.toHaveBeenCalled();
  });

  it('POST maps a service ForbiddenError to 403', async () => {
    const { ForbiddenError } = await import('@/server/http/errors');
    createLinkItem.mockRejectedValue(new ForbiddenError('forbidden'));
    expect((await callPost(validLink)).status).toBe(403);
  });
});
