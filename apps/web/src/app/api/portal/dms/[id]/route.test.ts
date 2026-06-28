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

const findOwnDmsById = vi.fn();
vi.mock('@/server/services/portal.service', () => ({
  findOwnDmsById: (...a: unknown[]) => findOwnDmsById(...a),
}));

const presign = vi.fn();
vi.mock('@/server/storage/storage', () => ({ storage: { presign: (...a: unknown[]) => presign(...a) } }));

const DMS_ID = 'dms-1';
async function callGet(): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest(`http://localhost/api/portal/dms/${DMS_ID}`), { params: Promise.resolve({ id: DMS_ID }) });
}

describe('GET /api/portal/dms/[id]', () => {
  beforeEach(() => {
    findOwnDmsById.mockReset();
    presign.mockReset().mockResolvedValue('https://signed.example/file');
  });

  it('presigns a download for a DMS row owned by the portal session', async () => {
    findOwnDmsById.mockResolvedValue({ id: DMS_ID, fileName: 'a.pdf', fileMime: 'application/pdf', fileSize: 10n, filePath: 'p/a.pdf' });
    const res = await callGet();
    expect(res.status).toBe(200);
    const body = await res.json();
    expect(body).toMatchObject({ id: DMS_ID, url: 'https://signed.example/file', expiresInSec: 60 });
    // Ownership is enforced in the service against the verified claims.
    expect(findOwnDmsById).toHaveBeenCalledWith(mockCtx, claims, DMS_ID);
    expect(presign).toHaveBeenCalledWith('p/a.pdf', 'get', 60);
  });

  it('maps a service NotFoundError (foreign id) to 404', async () => {
    const { NotFoundError } = await import('@/server/http/errors');
    findOwnDmsById.mockRejectedValueOnce(new NotFoundError('dms'));
    expect((await callGet()).status).toBe(404);
    expect(presign).not.toHaveBeenCalled();
  });
});
