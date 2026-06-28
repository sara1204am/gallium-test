import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mockLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() };
const mockCtx = { requestId: 'test-request-id', ip: '127.0.0.1', prisma: {}, redis: {}, logger: mockLogger };

vi.mock('@/server/http/context', () => ({
  buildContext: vi.fn(() => mockCtx),
  extractIp: vi.fn(() => '127.0.0.1'),
}));

const BENEF_ID = 'benef-1111';
const claims = { sub: BENEF_ID, beneficiaryId: BENEF_ID, email: 'b@example.com' };

vi.mock('@/server/http/with-portal-auth', () => {
  // biome-ignore lint/suspicious/noExplicitAny: test harness passthrough.
  const withPortalAuth = (handler: any) => async (req: any, routeCtx?: any) => {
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
  return { withPortalAuth };
});

const listBeneficiaryLibraryItems = vi.fn();
const listBeneficiaryFavorites = vi.fn();
vi.mock('@/server/services/portal-library.service', () => ({
  listBeneficiaryLibraryItems: (...a: unknown[]) => listBeneficiaryLibraryItems(...a),
  listBeneficiaryFavorites: (...a: unknown[]) => listBeneficiaryFavorites(...a),
}));

async function callGet(qs = ''): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest(`http://localhost/api/portal/library${qs}`), { params: Promise.resolve({}) });
}

describe('GET /api/portal/library', () => {
  beforeEach(() => {
    listBeneficiaryLibraryItems.mockReset().mockResolvedValue({ items: [] });
    listBeneficiaryFavorites.mockReset().mockResolvedValue({ items: ['fav'] });
  });

  it('lists items scoped by beneficiaryId', async () => {
    const res = await callGet('?type=guide&search=tax');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ items: [] });
    expect(listBeneficiaryLibraryItems).toHaveBeenCalledWith(BENEF_ID, expect.objectContaining({ type: 'guide', search: 'tax' }));
    expect(listBeneficiaryFavorites).not.toHaveBeenCalled();
  });

  it('routes to favorites when favorites=1', async () => {
    const res = await callGet('?favorites=1');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ items: ['fav'] });
    expect(listBeneficiaryFavorites).toHaveBeenCalledWith(BENEF_ID, expect.any(Object));
  });

  it('returns 400 on an invalid query (limit > 50)', async () => {
    const res = await callGet('?limit=999');
    expect(res.status).toBe(400);
    expect(listBeneficiaryLibraryItems).not.toHaveBeenCalled();
  });

  it('maps a thrown service error to its status', async () => {
    const { ForbiddenError } = await import('@/server/http/errors');
    listBeneficiaryLibraryItems.mockRejectedValueOnce(new ForbiddenError('forbidden'));
    expect((await callGet()).status).toBe(403);
  });
});
