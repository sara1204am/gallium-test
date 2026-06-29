import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mockLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() };
const mockCtx = { requestId: 'r', ip: '127.0.0.1', prisma: {}, redis: {}, logger: mockLogger };

vi.mock('@/server/http/context', () => ({
  buildContext: vi.fn(() => mockCtx),
  extractIp: vi.fn(() => '127.0.0.1'),
}));

const checkRecoveryIpRate = vi.fn();
vi.mock('@/server/auth/rate-limit', () => ({
  checkRecoveryIpRate: (...a: unknown[]) => checkRecoveryIpRate(...a),
}));

const requestRecoveryLink = vi.fn();
vi.mock('@/server/services/passkey-recovery.service', () => ({
  requestRecoveryLink: (...a: unknown[]) => requestRecoveryLink(...a),
}));

const writeAudit = vi.fn();
vi.mock('@/server/http/audit', () => ({ writeAudit: (...a: unknown[]) => writeAudit(...a) }));

async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest('http://localhost/api/auth/passkey/recovery/request-link', {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req);
}

describe('POST /api/auth/passkey/recovery/request-link', () => {
  beforeEach(() => {
    checkRecoveryIpRate.mockReset().mockResolvedValue(undefined);
    writeAudit.mockReset().mockResolvedValue(undefined);
    requestRecoveryLink.mockReset().mockResolvedValue({ outcome: 'sent' });
  });

  it('returns the generic OK and audits the true outcome (200)', async () => {
    const res = await callPost({ email: 'a@example.com' });
    expect(res.status).toBe(200);
    expect((await res.json()).ok).toBe(true);
    expect(writeAudit).toHaveBeenCalledWith(mockCtx, expect.objectContaining({
      logType: 'passkey.recovery.request_link.sent',
    }));
  });

  it('rejects an invalid email with 400', async () => {
    const res = await callPost({ email: 'nope' });
    expect(res.status).toBe(400);
    expect(checkRecoveryIpRate).not.toHaveBeenCalled();
  });

  it('maps a RateLimitError to 429', async () => {
    const { RateLimitError } = await import('@/server/http/errors');
    checkRecoveryIpRate.mockRejectedValueOnce(new RateLimitError(3600));
    expect((await callPost({ email: 'a@example.com' })).status).toBe(429);
    expect(requestRecoveryLink).not.toHaveBeenCalled();
  });

  it('maps an unexpected error to 500', async () => {
    requestRecoveryLink.mockRejectedValueOnce(new Error('boom'));
    expect((await callPost({ email: 'a@example.com' })).status).toBe(500);
  });
});
