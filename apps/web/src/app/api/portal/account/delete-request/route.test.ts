import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mockLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() };
const beneficiaryUpdate = vi.fn();
const mockCtx = {
  requestId: 'test-request-id', ip: '127.0.0.1', redis: {}, logger: mockLogger,
  prisma: { beneficiary: { update: (...a: unknown[]) => beneficiaryUpdate(...a) } },
};

vi.mock('@/server/http/context', () => ({
  buildContext: vi.fn(() => mockCtx),
  extractIp: vi.fn(() => '127.0.0.1'),
}));

// `after()` runs side-effects off the response path; run the callback inline so
// we can assert the email enqueue.
vi.mock('next/server', async (orig) => {
  const actual = await orig<typeof import('next/server')>();
  return { ...actual, after: (cb: () => unknown) => { void cb(); } };
});

const BENEF_ID = 'benef-1111';
const claims = { sub: BENEF_ID, beneficiaryId: BENEF_ID, email: 'b@example.com' };

vi.mock('@/server/http/with-portal-auth', () => {
  // biome-ignore lint/suspicious/noExplicitAny: test harness passthrough.
  const withPortalAuth = (handler: any) => async (req: any, routeCtx?: any) => {
    const { fromHttpError } = await import('@/server/http/response');
    const { HttpError, ValidationError } = await import('@/server/http/errors');
    const { ZodError } = await import('zod');
    try {
      const params = routeCtx?.params ? await routeCtx.params : {};
      return await handler({ req, ctx: mockCtx, claims, params });
    } catch (e) {
      if (e instanceof ZodError) return fromHttpError(new ValidationError(e.flatten()));
      if (e instanceof HttpError) return fromHttpError(e);
      return Response.json({ error: { code: 'internal' } }, { status: 500 });
    }
  };
  return { withPortalAuth };
});

const queueAdd = vi.fn();
vi.mock('@/server/queues/email.queue', () => ({ emailQueue: { add: (...a: unknown[]) => queueAdd(...a) } }));
vi.mock('@/server/mailer/templates/portal-deletion-request', () => ({
  renderPortalDeletionRequest: vi.fn(() => ({ subject: 's', html: 'h', text: 't' })),
}));

async function callPost(): Promise<Response> {
  const { POST } = await import('./route');
  return POST(new NextRequest('http://localhost/api/portal/account/delete-request', { method: 'POST' }), { params: Promise.resolve({}) });
}

describe('POST /api/portal/account/delete-request', () => {
  beforeEach(() => {
    beneficiaryUpdate.mockReset();
    queueAdd.mockReset().mockResolvedValue(undefined);
  });

  it('stamps deletionRequestedAt scoped by beneficiaryId and enqueues the email', async () => {
    beneficiaryUpdate.mockResolvedValue({ email: 'b@example.com', firstName: 'Ada', preferredLanguage: 'en' });
    const res = await callPost();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(beneficiaryUpdate).toHaveBeenCalledWith(expect.objectContaining({ where: { id: BENEF_ID } }));
    expect(queueAdd).toHaveBeenCalledWith('send', expect.objectContaining({ to: 'b@example.com' }));
  });

  it('skips the email when the beneficiary has no email', async () => {
    beneficiaryUpdate.mockResolvedValue({ email: null, firstName: 'Ada', preferredLanguage: 'en' });
    const res = await callPost();
    expect(res.status).toBe(200);
    expect(queueAdd).not.toHaveBeenCalled();
  });

  it('maps a thrown prisma/service error to 500', async () => {
    beneficiaryUpdate.mockRejectedValueOnce(new Error('db down'));
    expect((await callPost()).status).toBe(500);
  });
});
