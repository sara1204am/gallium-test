import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import type { RequestContext } from '@/server/http/context';

// ── harness mocks (mirrors app/api/**/route.test.ts) ──────────────────────────
const mockLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() };
const mockCtx = { requestId: 'test-request-id', ip: '127.0.0.1', prisma: {}, redis: {}, logger: mockLogger } as unknown as RequestContext;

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

const listAgreementsService = vi.fn();
const createAgreementService = vi.fn();
vi.mock('@/server/services/consent.service', () => ({
  listAgreementsService: (...a: unknown[]) => listAgreementsService(...a),
  createAgreementService: (...a: unknown[]) => createAgreementService(...a),
}));

async function callGet(qs = ''): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest(`http://localhost/api/admin/consent${qs}`), { params: Promise.resolve({}) });
}
async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest('http://localhost/api/admin/consent', {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req, { params: Promise.resolve({}) });
}

describe('GET/POST /api/admin/consent', () => {
  beforeEach(() => {
    listAgreementsService.mockReset();
    createAgreementService.mockReset();
  });

  it('GET lists agreements (200) with the parsed audience', async () => {
    listAgreementsService.mockResolvedValue([{ id: 'a1' }]);
    const res = await callGet('?audience=staff');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual([{ id: 'a1' }]);
    expect(listAgreementsService).toHaveBeenCalledWith(mockCtx, 'staff');
  });

  it('GET rejects an invalid audience with 400', async () => {
    const res = await callGet('?audience=nope');
    expect(res.status).toBe(400);
    expect(listAgreementsService).not.toHaveBeenCalled();
  });

  it('GET maps a thrown service error to its status (403)', async () => {
    const { ForbiddenError } = await import('@/server/http/errors');
    listAgreementsService.mockRejectedValueOnce(new ForbiddenError('forbidden'));
    expect((await callGet()).status).toBe(403);
  });

  it('POST creates an agreement and returns 201 with the parsed input', async () => {
    createAgreementService.mockResolvedValue({ id: 'a1', versionId: 'v1' });
    const res = await callPost({ versionId: 'v1', audience: 'staff' });
    expect(res.status).toBe(201);
    expect(createAgreementService).toHaveBeenCalledWith(mockCtx, { versionId: 'v1', audience: 'staff' });
  });

  it('POST rejects an invalid body with 400', async () => {
    const res = await callPost({ versionId: '', audience: 'staff', extra: 1 });
    expect(res.status).toBe(400);
    expect(createAgreementService).not.toHaveBeenCalled();
  });

  it('POST maps a thrown service error to its status (409)', async () => {
    const { ConflictError } = await import('@/server/http/errors');
    createAgreementService.mockRejectedValueOnce(new ConflictError('duplicate'));
    expect((await callPost({ versionId: 'v1', audience: 'staff' })).status).toBe(409);
  });
});
