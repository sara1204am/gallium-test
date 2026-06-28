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

const listIndicatorsService = vi.fn();
const createIndicatorService = vi.fn();
vi.mock('@/server/services/outcome.service', () => ({
  listIndicatorsService: (...a: unknown[]) => listIndicatorsService(...a),
  createIndicatorService: (...a: unknown[]) => createIndicatorService(...a),
}));

async function callGet(qs = ''): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest(`http://localhost/api/admin/indicators${qs}`), { params: Promise.resolve({}) });
}
async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest('http://localhost/api/admin/indicators', {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req, { params: Promise.resolve({}) });
}

const goodBody = { code: 'wellbeing_score', name: 'Wellbeing', scaleId: 'scale-1' };

describe('GET/POST /api/admin/indicators', () => {
  beforeEach(() => {
    listIndicatorsService.mockReset();
    createIndicatorService.mockReset();
  });

  it('GET lists indicators (200)', async () => {
    listIndicatorsService.mockResolvedValue({ rows: [] });
    const res = await callGet('?limit=10');
    expect(res.status).toBe(200);
    expect(listIndicatorsService).toHaveBeenCalled();
  });

  it('GET rejects a bad query with 400', async () => {
    const res = await callGet('?limit=0');
    expect(res.status).toBe(400);
  });

  it('POST creates an indicator (201)', async () => {
    createIndicatorService.mockResolvedValue({ id: 'ind-1' });
    const res = await callPost(goodBody);
    expect(res.status).toBe(201);
    expect(createIndicatorService).toHaveBeenCalledWith(mockCtx, expect.objectContaining({ code: 'wellbeing_score' }));
  });

  it('POST rejects an invalid code with 400', async () => {
    const res = await callPost({ ...goodBody, code: 'Bad Code!' });
    expect(res.status).toBe(400);
    expect(createIndicatorService).not.toHaveBeenCalled();
  });

  it('POST maps a thrown ConflictError to 409', async () => {
    const { ConflictError } = await import('@/server/http/errors');
    createIndicatorService.mockRejectedValue(new ConflictError('dup_code'));
    expect((await callPost(goodBody)).status).toBe(409);
  });
});
