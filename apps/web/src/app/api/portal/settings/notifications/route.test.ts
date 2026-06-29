import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mockLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() };
const findFirst = vi.fn();
const update = vi.fn();
const mockCtx = {
  requestId: 'test-request-id', ip: '127.0.0.1', redis: {}, logger: mockLogger,
  prisma: { beneficiary: { findFirst: (...a: unknown[]) => findFirst(...a), update: (...a: unknown[]) => update(...a) } },
};

vi.mock('@/server/http/context', () => ({
  buildContext: vi.fn(() => mockCtx),
  extractIp: vi.fn(() => '127.0.0.1'),
}));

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

async function callPatch(body: unknown): Promise<Response> {
  const { PATCH } = await import('./route');
  const req = new NextRequest('http://localhost/api/portal/settings/notifications', {
    method: 'PATCH', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return PATCH(req, { params: Promise.resolve({}) });
}

const goodPrefs = {
  formAssigned: true, docApproved: false, docNeedsAttention: true, ticketReplied: false, announcements: true,
};

describe('PATCH /api/portal/settings/notifications', () => {
  beforeEach(() => {
    findFirst.mockReset().mockResolvedValue({ objectField: {} });
    update.mockReset().mockResolvedValue({});
  });

  it('persists prefs scoped by the JWT beneficiaryId', async () => {
    const res = await callPatch(goodPrefs);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(findFirst).toHaveBeenCalledWith(expect.objectContaining({ where: { id: BENEF_ID } }));
    expect(update).toHaveBeenCalledWith(expect.objectContaining({ where: { id: BENEF_ID } }));
  });

  it('returns 400 when a flag has the wrong type', async () => {
    const res = await callPatch({ ...goodPrefs, formAssigned: 'yes' });
    expect(res.status).toBe(400);
    expect(update).not.toHaveBeenCalled();
  });

  it('maps a thrown prisma error to 500', async () => {
    update.mockRejectedValueOnce(new Error('db down'));
    expect((await callPatch(goodPrefs)).status).toBe(500);
  });
});
