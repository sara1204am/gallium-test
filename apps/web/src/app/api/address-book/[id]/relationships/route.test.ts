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

const listContactRelationships = vi.fn();
const addRelationship = vi.fn();
vi.mock('@/server/services/address-book.service', () => ({
  listContactRelationships: (...a: unknown[]) => listContactRelationships(...a),
  addRelationship: (...a: unknown[]) => addRelationship(...a),
}));

const ID = 'contact-1';
async function callGet(): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest(`http://localhost/api/address-book/${ID}/relationships`), { params: Promise.resolve({ id: ID }) });
}
async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest(`http://localhost/api/address-book/${ID}/relationships`, {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req, { params: Promise.resolve({ id: ID }) });
}

describe('GET/POST /api/address-book/[id]/relationships', () => {
  beforeEach(() => {
    listContactRelationships.mockReset();
    addRelationship.mockReset();
  });

  it('GET lists relationships (200)', async () => {
    listContactRelationships.mockResolvedValue([{ id: 'r1' }]);
    const res = await callGet();
    expect(res.status).toBe(200);
    expect(listContactRelationships).toHaveBeenCalledWith(mockCtx, ['admin'], ID);
  });

  it('POST adds a relationship (201)', async () => {
    addRelationship.mockResolvedValue({ id: 'r1' });
    const res = await callPost({ toId: 'contact-2', relationshipType: 'spouse' });
    expect(res.status).toBe(201);
    expect(addRelationship).toHaveBeenCalledWith(mockCtx, ['admin'], ID, { toId: 'contact-2', relationshipType: 'spouse' });
  });

  it('POST rejects a missing relationshipType with 400 (never adds)', async () => {
    const res = await callPost({ toId: 'contact-2' });
    expect(res.status).toBe(400);
    expect(addRelationship).not.toHaveBeenCalled();
  });

  it('POST maps a service NotFoundError to 404', async () => {
    const { NotFoundError } = await import('@/server/http/errors');
    addRelationship.mockRejectedValueOnce(new NotFoundError('contact'));
    expect((await callPost({ toId: 'contact-2', relationshipType: 'spouse' })).status).toBe(404);
  });
});
