import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mockLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() };
const mockCtx = { requestId: 'test-request-id', ip: '127.0.0.1', prisma: {}, redis: {}, logger: mockLogger };

vi.mock('@/server/http/context', () => ({
  buildContext: vi.fn(() => mockCtx),
  extractIp: vi.fn(() => '127.0.0.1'),
}));

vi.mock('@/server/http/with-auth', () => {
  const requireAuth = vi.fn().mockResolvedValue({
    sub: 'user-1', email: 'staff@example.com', roles: ['admin'], officeIds: ['office-1'],
  });
  // biome-ignore lint/suspicious/noExplicitAny: test harness passthrough mirroring the wrapper's generic signature.
  const withAuth = (handler: any) => async (req: any, routeCtx?: any) => {
    const { fromHttpError } = await import('@/server/http/response');
    const { HttpError, ValidationError } = await import('@/server/http/errors');
    const { ZodError } = await import('zod');
    try {
      const claims = await requireAuth(req);
      const params = routeCtx?.params ? await routeCtx.params : {};
      return await handler({ req, ctx: mockCtx, claims, params });
    } catch (e) {
      if (e instanceof ZodError) return fromHttpError(new ValidationError(e.flatten()));
      if (e instanceof HttpError) return fromHttpError(e);
      return Response.json({ error: { code: 'internal' } }, { status: 500 });
    }
  };
  return { requireAuth, withAuth };
});

const exportBeneficiariesService = vi.fn();
vi.mock('@/server/services/beneficiary.service', () => ({
  exportBeneficiariesService: (...a: unknown[]) => exportBeneficiariesService(...a),
}));

const buildCsv = vi.fn((..._a: unknown[]) => 'csv-bytes');
const buildXlsx = vi.fn(async (..._a: unknown[]) => new ArrayBuffer(8));
const exportContentType = vi.fn((...a: unknown[]) => (a[0] === 'xlsx' ? 'application/xlsx' : 'text/csv'));
vi.mock('@/server/services/_list/list-export', () => ({
  buildCsv: (...a: unknown[]) => buildCsv(...a),
  buildXlsx: (...a: unknown[]) => buildXlsx(...a),
  exportContentType: (...a: unknown[]) => exportContentType(...a),
}));

async function callGet(qs: string): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest(`http://localhost/api/beneficiaries/export${qs}`), { params: Promise.resolve({}) });
}

describe('GET /api/beneficiaries/export', () => {
  beforeEach(() => {
    exportBeneficiariesService.mockReset().mockResolvedValue({ columns: ['firstName'], rows: [], capped: false });
    buildCsv.mockClear();
    buildXlsx.mockClear();
  });

  it('streams a CSV by default (200) with attachment headers', async () => {
    const res = await callGet('');
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('text/csv');
    expect(res.headers.get('content-disposition')).toContain('beneficiaries.csv');
    expect(exportBeneficiariesService).toHaveBeenCalledWith(mockCtx, expect.objectContaining({ format: 'csv' }));
    expect(buildCsv).toHaveBeenCalled();
  });

  it('flags x-export-capped when the service trims the dataset', async () => {
    exportBeneficiariesService.mockResolvedValue({ columns: ['firstName'], rows: [], capped: true });
    const res = await callGet('?format=xlsx');
    expect(res.status).toBe(200);
    expect(res.headers.get('x-export-capped')).toBe('1');
    expect(buildXlsx).toHaveBeenCalled();
  });

  it('rejects an invalid format with 400', async () => {
    const res = await callGet('?format=pdf');
    expect(res.status).toBe(400);
    expect(exportBeneficiariesService).not.toHaveBeenCalled();
  });

  it('maps a service ForbiddenError to 403', async () => {
    const { ForbiddenError } = await import('@/server/http/errors');
    exportBeneficiariesService.mockRejectedValue(new ForbiddenError('forbidden'));
    expect((await callGet('')).status).toBe(403);
  });
});
