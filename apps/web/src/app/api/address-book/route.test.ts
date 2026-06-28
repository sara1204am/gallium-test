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

const listContacts = vi.fn();
const createContactService = vi.fn();
vi.mock('@/server/services/address-book.service', () => ({
  listContacts: (...a: unknown[]) => listContacts(...a),
  createContactService: (...a: unknown[]) => createContactService(...a),
}));

async function callGet(qs = ''): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest(`http://localhost/api/address-book${qs}`), { params: Promise.resolve({}) });
}
async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest('http://localhost/api/address-book', {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req, { params: Promise.resolve({}) });
}

const validBody = { firstName: 'Ada', lastName: 'Lovelace', email: 'ada@example.com' };

describe('GET/POST /api/address-book', () => {
  beforeEach(() => {
    listContacts.mockReset();
    createContactService.mockReset();
  });

  it('GET lists contacts (200) with the parsed query', async () => {
    listContacts.mockResolvedValue({ items: [{ id: 'c1' }], nextCursor: null });
    const res = await callGet('?limit=10&search=ada');
    expect(res.status).toBe(200);
    expect(listContacts).toHaveBeenCalledWith(mockCtx, ['admin'], expect.objectContaining({ limit: 10, search: 'ada' }));
  });

  it('GET rejects an out-of-range limit with 400', async () => {
    const res = await callGet('?limit=9999');
    expect(res.status).toBe(400);
    expect(listContacts).not.toHaveBeenCalled();
  });

  it('POST creates a contact and returns 201', async () => {
    createContactService.mockResolvedValue({ id: 'c1', firstName: 'Ada' });
    const res = await callPost(validBody);
    expect(res.status).toBe(201);
    expect(createContactService).toHaveBeenCalledWith(mockCtx, ['admin'], 'user-1', expect.objectContaining({ firstName: 'Ada' }));
  });

  it('POST rejects a missing lastName with 400', async () => {
    const res = await callPost({ firstName: 'Ada' });
    expect(res.status).toBe(400);
    expect(createContactService).not.toHaveBeenCalled();
  });

  it('POST maps a service ForbiddenError to 403', async () => {
    const { ForbiddenError } = await import('@/server/http/errors');
    createContactService.mockRejectedValue(new ForbiddenError('forbidden'));
    expect((await callPost(validBody)).status).toBe(403);
  });
});
