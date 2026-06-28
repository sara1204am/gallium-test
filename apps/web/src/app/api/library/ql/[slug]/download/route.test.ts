import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import type { RequestContext } from '@/server/http/context';

// This route does NOT use withAuth — it builds its own context and maps
// HttpError itself (public QuickLink download). Mock at those boundaries.
const mockLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() };
const mockCtx = { requestId: 'test-request-id', ip: '127.0.0.1', prisma: {}, redis: {}, logger: mockLogger } as unknown as RequestContext;

vi.mock('@/server/http/context', () => ({
  buildContext: vi.fn(() => mockCtx),
  extractIp: vi.fn(() => '127.0.0.1'),
}));

const checkQuickLinkRate = vi.fn();
vi.mock('@/server/auth/rate-limit', () => ({ checkQuickLinkRate: (...a: unknown[]) => checkQuickLinkRate(...a) }));

const getPublicDownloadUrl = vi.fn();
vi.mock('@/server/services/library.service', () => ({ getPublicDownloadUrl: (...a: unknown[]) => getPublicDownloadUrl(...a) }));

const SLUG = 'abc123';
const params = Promise.resolve({ slug: SLUG });

async function callGet(): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest(`http://localhost/api/library/ql/${SLUG}/download`), { params });
}

describe('GET /api/library/ql/[slug]/download', () => {
  beforeEach(() => {
    checkQuickLinkRate.mockReset().mockResolvedValue(undefined);
    getPublicDownloadUrl.mockReset().mockResolvedValue({ url: 'https://minio.local/presigned', filename: 'report.pdf' });
  });

  it('302-redirects to the presigned URL with the filename header', async () => {
    const res = await callGet();
    expect(res.status).toBe(302);
    expect(res.headers.get('location')).toBe('https://minio.local/presigned');
    expect(res.headers.get('x-filename')).toBe('report.pdf');
    expect(res.headers.get('cache-control')).toBe('no-store');
    expect(getPublicDownloadUrl).toHaveBeenCalledWith(mockCtx, SLUG);
  });

  it('maps a service NotFoundError to 404', async () => {
    const { NotFoundError } = await import('@/server/http/errors');
    getPublicDownloadUrl.mockRejectedValue(new NotFoundError('quicklink_not_found'));
    expect((await callGet()).status).toBe(404);
  });

  it('maps a rate-limit error to 429', async () => {
    const { RateLimitError } = await import('@/server/http/errors');
    checkQuickLinkRate.mockRejectedValue(new RateLimitError(60));
    const res = await callGet();
    expect(res.status).toBe(429);
    expect(getPublicDownloadUrl).not.toHaveBeenCalled();
  });

  it('maps an unexpected error to 500', async () => {
    getPublicDownloadUrl.mockRejectedValue(new Error('boom'));
    expect((await callGet()).status).toBe(500);
  });
});
