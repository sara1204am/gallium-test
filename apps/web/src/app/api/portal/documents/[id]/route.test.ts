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

const getBeneficiaryDocument = vi.fn();
const deleteBeneficiaryDocument = vi.fn();
vi.mock('@/server/services/portal-documents.service', () => ({
  getBeneficiaryDocument: (...a: unknown[]) => getBeneficiaryDocument(...a),
  deleteBeneficiaryDocument: (...a: unknown[]) => deleteBeneficiaryDocument(...a),
}));

const DOC_ID = 'doc-1';
async function callGet(): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest(`http://localhost/api/portal/documents/${DOC_ID}`), { params: Promise.resolve({ id: DOC_ID }) });
}
async function callDelete(): Promise<Response> {
  const { DELETE } = await import('./route');
  const req = new NextRequest(`http://localhost/api/portal/documents/${DOC_ID}`, { method: 'DELETE' });
  return DELETE(req, { params: Promise.resolve({ id: DOC_ID }) });
}

describe('GET/DELETE /api/portal/documents/[id]', () => {
  beforeEach(() => {
    getBeneficiaryDocument.mockReset();
    deleteBeneficiaryDocument.mockReset();
  });

  it('GET returns the document scoped by docId + beneficiaryId', async () => {
    getBeneficiaryDocument.mockResolvedValue({ id: DOC_ID });
    const res = await callGet();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ id: DOC_ID });
    expect(getBeneficiaryDocument).toHaveBeenCalledWith(DOC_ID, BENEF_ID);
  });

  it('GET maps a thrown NotFound to 404', async () => {
    const { NotFoundError } = await import('@/server/http/errors');
    getBeneficiaryDocument.mockRejectedValueOnce(new NotFoundError('document'));
    expect((await callGet()).status).toBe(404);
  });

  it('DELETE removes the document and returns ok', async () => {
    deleteBeneficiaryDocument.mockResolvedValue(undefined);
    const res = await callDelete();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ ok: true });
    expect(deleteBeneficiaryDocument).toHaveBeenCalledWith(DOC_ID, BENEF_ID);
  });

  it('DELETE maps a thrown service error to its status', async () => {
    const { ForbiddenError } = await import('@/server/http/errors');
    deleteBeneficiaryDocument.mockRejectedValueOnce(new ForbiddenError('forbidden'));
    expect((await callDelete()).status).toBe(403);
  });
});
