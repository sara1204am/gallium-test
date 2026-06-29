import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mockLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() };
const mockCtx = { requestId: 'r', ip: '127.0.0.1', prisma: {}, redis: {}, logger: mockLogger };

vi.mock('@/server/http/context', () => ({
  buildContext: vi.fn(() => mockCtx),
  extractIp: vi.fn(() => '127.0.0.1'),
}));

const acceptInvitationService = vi.fn();
vi.mock('@/server/services/invite.service', () => ({
  acceptInvitationService: (...a: unknown[]) => acceptInvitationService(...a),
}));

async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest('http://localhost/api/auth/accept-invite', {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req);
}

const goodBody = { token: 'invite-token', firstName: 'Ada', lastName: 'Lovelace', password: 'Password123!' };

describe('POST /api/auth/accept-invite', () => {
  beforeEach(() => {
    acceptInvitationService.mockReset().mockResolvedValue({
      user: { id: 'user-1', email: 'ada@example.com' },
      tokens: { access: 'a', refresh: 'r', csrf: 'c' },
    });
  });

  it('accepts the invite and issues the cookie trio (201)', async () => {
    const res = await callPost(goodBody);
    expect(res.status).toBe(201);
    expect(await res.json()).toEqual({ id: 'user-1', email: 'ada@example.com' });
    const setCookie = res.headers.get('set-cookie') ?? '';
    expect(setCookie).toContain('ga10_token=');
    expect(setCookie).toContain('ga10_refresh=');
    expect(setCookie).toContain('ga10_csrf=');
  });

  it('rejects an invalid body with 400', async () => {
    const res = await callPost({ token: '' });
    expect(res.status).toBe(400);
    expect(acceptInvitationService).not.toHaveBeenCalled();
  });

  it('maps a service NotFoundError (bad token) to 404', async () => {
    const { NotFoundError } = await import('@/server/http/errors');
    acceptInvitationService.mockRejectedValueOnce(new NotFoundError('invitation_not_found'));
    expect((await callPost(goodBody)).status).toBe(404);
  });
});
