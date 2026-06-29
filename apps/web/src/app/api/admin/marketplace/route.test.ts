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

const listMarketplace = vi.fn();
const publishListing = vi.fn();
vi.mock('@/server/services/marketplace.service', () => ({
  listMarketplace: (...a: unknown[]) => listMarketplace(...a),
  publishListing: (...a: unknown[]) => publishListing(...a),
}));

async function callGet(qs = ''): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest(`http://localhost/api/admin/marketplace${qs}`), { params: Promise.resolve({}) });
}
async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest('http://localhost/api/admin/marketplace', {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req, { params: Promise.resolve({}) });
}

describe('GET/POST /api/admin/marketplace', () => {
  beforeEach(() => {
    listMarketplace.mockReset();
    publishListing.mockReset();
  });

  it('GET lists with parsed query (200) scoped by roles', async () => {
    listMarketplace.mockResolvedValue([{ id: 'l1' }]);
    const res = await callGet('?status=active&take=10');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ listings: [{ id: 'l1' }] });
    expect(listMarketplace).toHaveBeenCalledWith(
      mockCtx,
      ['admin'],
      expect.objectContaining({ status: 'active', take: 10 }),
    );
  });

  it('GET rejects an invalid status enum with 400', async () => {
    const res = await callGet('?status=bogus');
    expect(res.status).toBe(400);
    expect(listMarketplace).not.toHaveBeenCalled();
  });

  it('POST publishes and returns 201 with parsed input', async () => {
    publishListing.mockResolvedValue({ id: 'l2' });
    const res = await callPost({ formDefinitionId: 'form-1', title: 'Intake' });
    expect(res.status).toBe(201);
    expect(publishListing).toHaveBeenCalledWith(
      mockCtx,
      ['admin'],
      expect.objectContaining({ formDefinitionId: 'form-1', title: 'Intake' }),
    );
  });

  it('POST rejects a missing formDefinitionId with 400', async () => {
    const res = await callPost({ title: 'Intake' });
    expect(res.status).toBe(400);
    expect(publishListing).not.toHaveBeenCalled();
  });
});
