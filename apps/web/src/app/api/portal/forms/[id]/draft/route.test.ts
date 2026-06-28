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

const saveDraft = vi.fn();
vi.mock('@/server/services/portal-forms.service', () => ({
  saveDraft: (...a: unknown[]) => saveDraft(...a),
}));

const FORM_ID = 'form-1';
async function callPut(body: unknown, raw = false): Promise<Response> {
  const { PUT } = await import('./route');
  const req = new NextRequest(`http://localhost/api/portal/forms/${FORM_ID}/draft`, {
    method: 'PUT',
    body: raw ? (body as string) : JSON.stringify(body),
    headers: { 'content-type': 'application/json' },
  });
  return PUT(req, { params: Promise.resolve({ id: FORM_ID }) });
}

describe('PUT /api/portal/forms/[id]/draft', () => {
  beforeEach(() => saveDraft.mockReset());

  it('saves the draft scoped by formId + beneficiaryId', async () => {
    saveDraft.mockResolvedValue(undefined);
    const res = await callPut({ draftJson: { q1: 'a' } });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(saveDraft).toHaveBeenCalledWith(FORM_ID, BENEF_ID, { q1: 'a' });
  });

  it('returns 400 on invalid JSON', async () => {
    const res = await callPut('{not json', true);
    expect(res.status).toBe(400);
    expect(saveDraft).not.toHaveBeenCalled();
  });

  it('returns 400 when draftJson is missing', async () => {
    const res = await callPut({});
    expect(res.status).toBe(400);
    expect(saveDraft).not.toHaveBeenCalled();
  });

  it('maps a thrown service error to its status', async () => {
    const { NotFoundError } = await import('@/server/http/errors');
    saveDraft.mockRejectedValueOnce(new NotFoundError('form'));
    expect((await callPut({ draftJson: {} })).status).toBe(404);
  });
});
