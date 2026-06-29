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
  return { requireAuth, withAuth, assertSyncV2: vi.fn(() => null) };
});

const suggestMetadata = vi.fn();
vi.mock('@/server/services/library.service', () => ({
  suggestMetadata: (...a: unknown[]) => suggestMetadata(...a),
}));

const validBody = { filename: 'report.pdf' };

async function callPost(body: unknown, raw = false): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest('http://localhost/api/library/suggest', {
    method: 'POST', body: raw ? (body as string) : JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req, { params: Promise.resolve({}) });
}

describe('POST /api/library/suggest', () => {
  beforeEach(() => suggestMetadata.mockReset());

  it('returns the suggested metadata (200)', async () => {
    suggestMetadata.mockResolvedValue({ name: 'Report', tags: ['pdf'] });
    const res = await callPost(validBody);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ name: 'Report', tags: ['pdf'] });
    expect(suggestMetadata).toHaveBeenCalledWith(mockCtx, ['admin'], expect.objectContaining({ filename: 'report.pdf' }));
  });

  it('returns 400 on invalid JSON', async () => {
    const res = await callPost('{not json', true);
    expect(res.status).toBe(400);
    expect(suggestMetadata).not.toHaveBeenCalled();
  });

  it('rejects a body with neither filename nor url (400)', async () => {
    const res = await callPost({});
    expect(res.status).toBe(400);
    expect(suggestMetadata).not.toHaveBeenCalled();
  });

  it('maps a thrown service error to its status', async () => {
    const { RateLimitError } = await import('@/server/http/errors');
    suggestMetadata.mockRejectedValueOnce(new RateLimitError(60));
    expect((await callPost(validBody)).status).toBe(429);
  });
});
