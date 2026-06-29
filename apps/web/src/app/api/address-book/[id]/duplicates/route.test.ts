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

const detectDuplicatesService = vi.fn();
vi.mock('@/server/services/address-book.service', () => ({
  detectDuplicatesService: (...a: unknown[]) => detectDuplicatesService(...a),
}));

const ID = 'contact-1';
async function callGet(qs = ''): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest(`http://localhost/api/address-book/${ID}/duplicates${qs}`), { params: Promise.resolve({ id: ID }) });
}

describe('GET /api/address-book/[id]/duplicates', () => {
  beforeEach(() => detectDuplicatesService.mockReset());

  it('returns duplicates (200), forwarding officeId when present', async () => {
    detectDuplicatesService.mockResolvedValue([{ id: 'dup-1' }]);
    const res = await callGet('?officeId=office-9');
    expect(res.status).toBe(200);
    expect(detectDuplicatesService).toHaveBeenCalledWith(mockCtx, ['admin'], ID, 'office-9');
  });

  it('passes undefined officeId when omitted', async () => {
    detectDuplicatesService.mockResolvedValue([]);
    await callGet();
    expect(detectDuplicatesService).toHaveBeenCalledWith(mockCtx, ['admin'], ID, undefined);
  });

  it('maps a service ForbiddenError to 403', async () => {
    const { ForbiddenError } = await import('@/server/http/errors');
    detectDuplicatesService.mockRejectedValueOnce(new ForbiddenError('forbidden'));
    expect((await callGet()).status).toBe(403);
  });
});
