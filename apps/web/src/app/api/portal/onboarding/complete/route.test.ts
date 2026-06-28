import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mockLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() };
const mockCtx = { requestId: 'test-request-id', ip: '127.0.0.1', prisma: {}, redis: {}, logger: mockLogger };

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

const beneficiaryUpdate = vi.fn();
const ecDeleteMany = vi.fn();
const ecCreateMany = vi.fn();
const $transaction = vi.fn();
vi.mock('@/server/prisma', () => ({
  prisma: { $transaction: (...a: unknown[]) => $transaction(...a) },
}));

async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest('http://localhost/api/portal/onboarding/complete', {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req, { params: Promise.resolve({}) });
}

const goodBody = {
  addressStreet: '1 Main St',
  emergencyContacts: [{ name: 'Bob', relation: 'brother', phone: '+15551234567' }],
};

describe('POST /api/portal/onboarding/complete', () => {
  beforeEach(() => {
    beneficiaryUpdate.mockReset().mockResolvedValue({});
    ecDeleteMany.mockReset().mockResolvedValue({});
    ecCreateMany.mockReset().mockResolvedValue({});
    $transaction.mockReset().mockImplementation(async (fn: (tx: unknown) => Promise<unknown>) =>
      fn({
        beneficiary: { update: beneficiaryUpdate },
        portal_emergency_contact: { deleteMany: ecDeleteMany, createMany: ecCreateMany },
      }),
    );
  });

  it('updates the beneficiary + contacts inside a transaction, scoped by beneficiaryId', async () => {
    const res = await callPost(goodBody);
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(beneficiaryUpdate).toHaveBeenCalledWith(expect.objectContaining({ where: { id: BENEF_ID } }));
    expect(ecDeleteMany).toHaveBeenCalledWith({ where: { beneficiaryId: BENEF_ID } });
    expect(ecCreateMany).toHaveBeenCalled();
  });

  it('returns 400 when the body is invalid (missing addressStreet)', async () => {
    const res = await callPost({ emergencyContacts: [] });
    expect(res.status).toBe(400);
    expect($transaction).not.toHaveBeenCalled();
  });

  it('maps a thrown transaction error to 500', async () => {
    $transaction.mockRejectedValueOnce(new Error('db down'));
    expect((await callPost(goodBody)).status).toBe(500);
  });
});
