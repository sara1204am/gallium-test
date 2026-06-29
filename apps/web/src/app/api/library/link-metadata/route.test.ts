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

const enforce = vi.fn();
vi.mock('@/server/auth/acl', () => ({ enforce: (...a: unknown[]) => enforce(...a) }));

const checkAiUserRate = vi.fn();
vi.mock('@/server/auth/rate-limit', () => ({ checkAiUserRate: (...a: unknown[]) => checkAiUserRate(...a) }));

const fetchLinkMetadata = vi.fn();
vi.mock('@/server/services/link-metadata', () => ({
  fetchLinkMetadata: (...a: unknown[]) => fetchLinkMetadata(...a),
}));

async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest('http://localhost/api/library/link-metadata', {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req, { params: Promise.resolve({}) });
}

describe('POST /api/library/link-metadata', () => {
  beforeEach(() => {
    enforce.mockReset().mockResolvedValue(true);
    checkAiUserRate.mockReset().mockResolvedValue(undefined);
    fetchLinkMetadata.mockReset();
  });

  it('returns fetched metadata (200)', async () => {
    fetchLinkMetadata.mockResolvedValue({ title: 'Example', favicon: 'https://example.com/f.ico' });
    const res = await callPost({ url: 'https://example.com' });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ title: 'Example', favicon: 'https://example.com/f.ico' });
    expect(fetchLinkMetadata).toHaveBeenCalledWith('https://example.com');
  });

  it('denies without library:write (403)', async () => {
    enforce.mockResolvedValue(false);
    expect((await callPost({ url: 'https://example.com' })).status).toBe(403);
    expect(checkAiUserRate).not.toHaveBeenCalled();
  });

  it('rejects an invalid url with 400', async () => {
    const res = await callPost({ url: 'not-a-url' });
    expect(res.status).toBe(400);
    expect(fetchLinkMetadata).not.toHaveBeenCalled();
  });

  it('maps a blocked_host fetch error to 400', async () => {
    fetchLinkMetadata.mockRejectedValue(new Error('blocked_host'));
    expect((await callPost({ url: 'https://example.com' })).status).toBe(400);
  });
});
