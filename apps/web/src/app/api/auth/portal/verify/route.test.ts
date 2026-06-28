import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mockLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() };
const mockCtx = { requestId: 'r', ip: '127.0.0.1', prisma: {}, redis: {}, logger: mockLogger };

vi.mock('@/server/http/context', () => ({
  buildContext: vi.fn(() => mockCtx),
  extractIp: vi.fn(() => '127.0.0.1'),
}));

const verifyMagicLink = vi.fn();
vi.mock('@/server/services/person-account.service', () => ({
  verifyMagicLink: (...a: unknown[]) => verifyMagicLink(...a),
}));

const TOKEN = 'a'.repeat(40);
async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest('http://localhost/api/auth/portal/verify', {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req);
}

describe('POST /api/auth/portal/verify', () => {
  beforeEach(() => {
    verifyMagicLink.mockReset().mockResolvedValue({
      account: { id: 'acc-1' },
      tokens: { access: 'a', csrf: 'c' },
    });
  });

  it('verifies and issues the portal cookies (200)', async () => {
    const res = await callPost({ token: TOKEN });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ account: { id: 'acc-1' } });
    const setCookie = res.headers.get('set-cookie') ?? '';
    expect(setCookie).toContain('ga10_portal_token=');
    expect(setCookie).toContain('ga10_portal_csrf=');
  });

  it('rejects a too-short token with 400', async () => {
    const res = await callPost({ token: 'short' });
    expect(res.status).toBe(400);
    expect(verifyMagicLink).not.toHaveBeenCalled();
  });

  it('maps a service UnauthorizedError to 401', async () => {
    const { UnauthorizedError } = await import('@/server/http/errors');
    verifyMagicLink.mockRejectedValueOnce(new UnauthorizedError('invalid_token'));
    expect((await callPost({ token: TOKEN })).status).toBe(401);
  });

  it('maps an unexpected error to 500', async () => {
    verifyMagicLink.mockRejectedValueOnce(new Error('boom'));
    expect((await callPost({ token: TOKEN })).status).toBe(500);
  });
});
