import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import type { RequestContext } from '@/server/http/context';

// PUBLIC route — no withAuth. It builds ctx directly and catches HttpError.
const mockLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() };
const mockCtx = { requestId: 'test-request-id', ip: '127.0.0.1', prisma: {}, redis: {}, logger: mockLogger } as unknown as RequestContext;

vi.mock('@/server/http/context', () => ({
  buildContext: vi.fn(() => mockCtx),
  extractIp: vi.fn(() => '127.0.0.1'),
}));

vi.mock('@/server/redis', () => ({ redis: {} }));

const consumeRateLimit = vi.fn();
vi.mock('@/server/http/rate-limit', () => ({
  consumeRateLimit: (...a: unknown[]) => consumeRateLimit(...a),
}));

const getStandaloneByToken = vi.fn();
const submitStandalone = vi.fn();
vi.mock('@/server/services/standalone-forms.service', () => ({
  getStandaloneByToken: (...a: unknown[]) => getStandaloneByToken(...a),
  submitStandalone: (...a: unknown[]) => submitStandalone(...a),
}));

const verifyTurnstile = vi.fn();
vi.mock('@/server/services/form-engine/turnstile', () => ({
  verifyTurnstile: (...a: unknown[]) => verifyTurnstile(...a),
}));

const TOKEN = 'tok-abc';
const params = Promise.resolve({ token: TOKEN });

async function callGet(): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest(`http://localhost/api/forms/public/${TOKEN}`), { params });
}
async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest(`http://localhost/api/forms/public/${TOKEN}`, {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req, { params });
}

describe('GET/POST /api/forms/public/[token] (public)', () => {
  beforeEach(() => {
    consumeRateLimit.mockReset().mockResolvedValue(undefined);
    getStandaloneByToken.mockReset();
    submitStandalone.mockReset();
    verifyTurnstile.mockReset().mockResolvedValue({ ok: true });
  });

  it('GET returns the form (200) by token', async () => {
    getStandaloneByToken.mockResolvedValue({ id: 'form-1', fields: [] });
    const res = await callGet();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ id: 'form-1', fields: [] });
    expect(getStandaloneByToken).toHaveBeenCalledWith(mockCtx, TOKEN);
  });

  it('GET maps a NotFoundError (bad/expired token) to 404', async () => {
    const { NotFoundError } = await import('@/server/http/errors');
    getStandaloneByToken.mockRejectedValue(new NotFoundError('token'));
    expect((await callGet()).status).toBe(404);
  });

  it('GET maps a RateLimitError to 429 (never hits the service)', async () => {
    const { RateLimitError } = await import('@/server/http/errors');
    consumeRateLimit.mockRejectedValue(new RateLimitError(60));
    expect((await callGet()).status).toBe(429);
    expect(getStandaloneByToken).not.toHaveBeenCalled();
  });

  it('POST submits values and returns 200', async () => {
    submitStandalone.mockResolvedValue({ ok: true, submissionId: 'sub-1' });
    const res = await callPost({ values: { name: 'Ada' } });
    expect(res.status).toBe(200);
    expect(submitStandalone).toHaveBeenCalledWith(mockCtx, TOKEN, { values: { name: 'Ada' } }, '127.0.0.1');
  });

  it('POST → 400 when the body fails schema (.strict unknown field)', async () => {
    const res = await callPost({ values: {}, bogus: 1 });
    expect(res.status).toBe(400);
    expect(submitStandalone).not.toHaveBeenCalled();
  });

  it('POST → 400 when Turnstile verification fails', async () => {
    verifyTurnstile.mockResolvedValue({ ok: false, errorCodes: ['bad'] });
    const res = await callPost({ values: { name: 'Ada' } });
    expect(res.status).toBe(400);
    expect(submitStandalone).not.toHaveBeenCalled();
  });
});
