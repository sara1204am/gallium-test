import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mockLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() };
const mockCtx = { requestId: 'r', ip: '127.0.0.1', prisma: {}, redis: {}, logger: mockLogger };

vi.mock('@/server/http/context', () => ({
  buildContext: vi.fn(() => mockCtx),
  extractIp: vi.fn(() => '127.0.0.1'),
}));

const checkPortalLoginRate = vi.fn();
vi.mock('@/server/auth/rate-limit', () => ({
  checkPortalLoginRate: (...a: unknown[]) => checkPortalLoginRate(...a),
}));

const login = vi.fn();
vi.mock('@/server/services/portal-auth.service', () => ({ login: (...a: unknown[]) => login(...a) }));

async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest('http://localhost/api/portal/login', {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req);
}

const goodBody = { usernameOrEmail: 'ada', password: 'pw' };

describe('POST /api/portal/login', () => {
  beforeEach(() => {
    checkPortalLoginRate.mockReset().mockResolvedValue(undefined);
    login.mockReset().mockResolvedValue({
      beneficiaryId: 'b-1', onboardingCompleted: true,
      session: { access: 'a', csrf: 'c' },
    });
  });

  it('logs in and issues portal cookies; routes to /portal when onboarded (200)', async () => {
    const res = await callPost(goodBody);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ beneficiaryId: 'b-1', next: '/portal' });
    const setCookie = res.headers.get('set-cookie') ?? '';
    expect(setCookie).toContain('ga10_portal_token=');
    expect(setCookie).toContain('ga10_portal_csrf=');
  });

  it('routes to /portal/onboarding when not onboarded', async () => {
    login.mockResolvedValueOnce({
      beneficiaryId: 'b-1', onboardingCompleted: false, session: { access: 'a', csrf: 'c' },
    });
    const res = await callPost(goodBody);
    expect(res.status).toBe(200);
    expect((await res.json()).next).toBe('/portal/onboarding');
  });

  it('rejects an invalid body with 400 and never rate-limits', async () => {
    const res = await callPost({ usernameOrEmail: '' });
    expect(res.status).toBe(400);
    expect(checkPortalLoginRate).not.toHaveBeenCalled();
  });

  it('maps a service UnauthorizedError to 401', async () => {
    const { UnauthorizedError } = await import('@/server/http/errors');
    login.mockRejectedValueOnce(new UnauthorizedError('invalid_credentials'));
    expect((await callPost(goodBody)).status).toBe(401);
  });

  it('maps an unexpected error to 500', async () => {
    login.mockRejectedValueOnce(new Error('boom'));
    expect((await callPost(goodBody)).status).toBe(500);
  });
});
