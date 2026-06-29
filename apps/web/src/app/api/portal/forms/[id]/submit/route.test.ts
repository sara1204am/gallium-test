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

const submitForm = vi.fn();
vi.mock('@/server/services/portal-forms.service', () => ({
  submitForm: (...a: unknown[]) => submitForm(...a),
}));

const FORM_ID = 'form-1';
async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest(`http://localhost/api/portal/forms/${FORM_ID}/submit`, {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req, { params: Promise.resolve({ id: FORM_ID }) });
}

describe('POST /api/portal/forms/[id]/submit', () => {
  beforeEach(() => submitForm.mockReset());

  it('submits the form scoped by formId + beneficiaryId', async () => {
    submitForm.mockResolvedValue({ status: 'submitted' });
    const res = await callPost({ responseJson: { q1: 'a' } });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ status: 'submitted' });
    expect(submitForm).toHaveBeenCalledWith(FORM_ID, BENEF_ID, { q1: 'a' });
  });

  it('returns 400 when responseJson is missing', async () => {
    const res = await callPost({});
    expect(res.status).toBe(400);
    expect(submitForm).not.toHaveBeenCalled();
  });

  it('maps a thrown service error to its status', async () => {
    const { NotFoundError } = await import('@/server/http/errors');
    submitForm.mockRejectedValueOnce(new NotFoundError('form'));
    expect((await callPost({ responseJson: {} })).status).toBe(404);
  });
});
