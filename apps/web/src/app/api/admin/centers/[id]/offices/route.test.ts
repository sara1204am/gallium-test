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

const listOfficeCentersService = vi.fn();
const attachOfficeCenterService = vi.fn();
vi.mock('@/server/services/org-link.service', () => ({
  listOfficeCentersService: (...a: unknown[]) => listOfficeCentersService(...a),
  attachOfficeCenterService: (...a: unknown[]) => attachOfficeCenterService(...a),
}));

const ID = '11111111-1111-1111-1111-111111111111';
const params = Promise.resolve({ id: ID });
const url = `http://localhost/api/admin/centers/${ID}/offices`;

async function callGet(): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest(url), { params });
}
async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest(url, {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req, { params });
}

describe('GET/POST /api/admin/centers/[id]/offices', () => {
  beforeEach(() => {
    listOfficeCentersService.mockReset();
    attachOfficeCenterService.mockReset();
  });

  it('GET lists office links (200) scoped by center id', async () => {
    listOfficeCentersService.mockResolvedValue([{ id: 'link-1' }]);
    const res = await callGet();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual([{ id: 'link-1' }]);
    expect(listOfficeCentersService).toHaveBeenCalledWith(mockCtx, ID);
  });

  it('POST attaches an office and returns 201', async () => {
    attachOfficeCenterService.mockResolvedValue({ id: 'link-2', officeId: 'office-9' });
    const res = await callPost({ targetId: 'office-9' });
    expect(res.status).toBe(201);
    expect(attachOfficeCenterService).toHaveBeenCalledWith(mockCtx, ID, 'office-9');
  });

  it('POST rejects an invalid body with 400', async () => {
    const res = await callPost({ wrong: 'x' });
    expect(res.status).toBe(400);
    expect(attachOfficeCenterService).not.toHaveBeenCalled();
  });

  it('POST maps a thrown service error to its status (409)', async () => {
    const { ConflictError } = await import('@/server/http/errors');
    attachOfficeCenterService.mockRejectedValueOnce(new ConflictError('already_linked'));
    expect((await callPost({ targetId: 'office-9' })).status).toBe(409);
  });
});
