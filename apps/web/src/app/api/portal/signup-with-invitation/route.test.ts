import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mockLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() };
const mockCtx = { requestId: 'r', ip: '127.0.0.1', prisma: {}, redis: {}, logger: mockLogger };

vi.mock('@/server/http/context', () => ({
  buildContext: vi.fn(() => mockCtx),
  extractIp: vi.fn(() => '127.0.0.1'),
}));

const checkPortalInvitedSignupRate = vi.fn();
vi.mock('@/server/auth/rate-limit', () => ({
  checkPortalInvitedSignupRate: (...a: unknown[]) => checkPortalInvitedSignupRate(...a),
}));

const signupWithInvitation = vi.fn();
vi.mock('@/server/services/portal-auth.service', () => ({
  signupWithInvitation: (...a: unknown[]) => signupWithInvitation(...a),
}));

async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest('http://localhost/api/portal/signup-with-invitation', {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req);
}

const goodBody = { invitationCode: 'INVITE12', username: 'ada_l', password: 'Password123!' };

describe('POST /api/portal/signup-with-invitation', () => {
  beforeEach(() => {
    checkPortalInvitedSignupRate.mockReset().mockResolvedValue(undefined);
    signupWithInvitation.mockReset().mockResolvedValue({
      beneficiaryId: 'b-1', session: { access: 'a', csrf: 'c' },
    });
  });

  it('consumes the invite, issues cookies, redirects to onboarding (201)', async () => {
    const res = await callPost(goodBody);
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ beneficiaryId: 'b-1', next: '/portal/onboarding' });
    const setCookie = res.headers.get('set-cookie') ?? '';
    expect(setCookie).toContain('ga10_portal_token=');
    expect(setCookie).toContain('ga10_portal_csrf=');
  });

  it('rejects a short invitation code with 400', async () => {
    const res = await callPost({ ...goodBody, invitationCode: 'x' });
    expect(res.status).toBe(400);
    expect(checkPortalInvitedSignupRate).not.toHaveBeenCalled();
  });

  it('maps a service NotFoundError (bad code) to 404', async () => {
    const { NotFoundError } = await import('@/server/http/errors');
    signupWithInvitation.mockRejectedValueOnce(new NotFoundError('invitation_not_found'));
    expect((await callPost(goodBody)).status).toBe(404);
  });

  it('maps an unexpected error to 500', async () => {
    signupWithInvitation.mockRejectedValueOnce(new Error('boom'));
    expect((await callPost(goodBody)).status).toBe(500);
  });
});
