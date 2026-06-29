import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mockLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() };
const mockCtx = { requestId: 'test-request-id', ip: '127.0.0.1', prisma: {}, redis: {}, logger: mockLogger, user: { id: 'acct-1' } };

vi.mock('@/server/http/context', () => ({
  buildContext: vi.fn(() => mockCtx),
  extractIp: vi.fn(() => '127.0.0.1'),
}));

const BENEF_ID = 'benef-1111';
const claims = { sub: BENEF_ID, beneficiaryId: BENEF_ID, email: 'b@example.com' };

// Passthrough wrapper that injects portal claims and maps typed/Zod errors,
// mirroring the real with-portal-auth.ts.
vi.mock('@/server/http/with-portal-auth', () => {
  // biome-ignore lint/suspicious/noExplicitAny: test harness passthrough mirroring the wrapper's generic signature.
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

const listBeneficiaryDocuments = vi.fn();
const uploadDocument = vi.fn();
vi.mock('@/server/services/portal-documents.service', () => ({
  listBeneficiaryDocuments: (...a: unknown[]) => listBeneficiaryDocuments(...a),
  uploadDocument: (...a: unknown[]) => uploadDocument(...a),
}));

async function callGet(qs = ''): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest(`http://localhost/api/portal/documents${qs}`), { params: Promise.resolve({}) });
}
async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest('http://localhost/api/portal/documents', {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req, { params: Promise.resolve({}) });
}

const goodUpload = { categoryCt: 'id', name: 'passport.pdf', mimeType: 'application/pdf', sizeBytes: 1234 };

describe('GET/POST /api/portal/documents', () => {
  beforeEach(() => {
    listBeneficiaryDocuments.mockReset();
    uploadDocument.mockReset();
  });

  it('GET lists documents scoped by the JWT beneficiaryId', async () => {
    listBeneficiaryDocuments.mockResolvedValue({ items: [], total: 0 });
    const res = await callGet('?page=1&limit=10');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ items: [], total: 0 });
    expect(listBeneficiaryDocuments).toHaveBeenCalledWith(BENEF_ID, { page: 1, limit: 10 });
  });

  it('GET returns 400 on an invalid query (limit > 50)', async () => {
    const res = await callGet('?limit=999');
    expect(res.status).toBe(400);
    expect(listBeneficiaryDocuments).not.toHaveBeenCalled();
  });

  it('POST uploads scoped by beneficiaryId and returns 201', async () => {
    uploadDocument.mockResolvedValue({ id: 'doc-1' });
    const res = await callPost(goodUpload);
    expect(res.status).toBe(201);
    expect(uploadDocument).toHaveBeenCalledWith(BENEF_ID, expect.objectContaining({ name: 'passport.pdf', userId: 'acct-1' }));
  });

  it('POST returns 400 on an invalid body', async () => {
    const res = await callPost({ name: '' });
    expect(res.status).toBe(400);
    expect(uploadDocument).not.toHaveBeenCalled();
  });

  it('POST maps a thrown service error to its status', async () => {
    const { ForbiddenError } = await import('@/server/http/errors');
    uploadDocument.mockRejectedValueOnce(new ForbiddenError('forbidden'));
    expect((await callPost(goodUpload)).status).toBe(403);
  });
});
