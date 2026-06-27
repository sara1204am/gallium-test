import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import type { RequestContext } from '@/server/http/context';

const mockLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() };
const mockCtx = { requestId: 'test-request-id', ip: '127.0.0.1', prisma: {}, redis: {}, logger: mockLogger } as unknown as RequestContext;

vi.mock('@/server/http/context', () => ({
  buildContext: vi.fn(() => mockCtx),
  extractIp: vi.fn(() => '127.0.0.1'),
}));

const claims = { sub: 'user-1', email: 'staff@example.com', roles: ['admin'], officeIds: ['office-1'] };
vi.mock('@/server/http/with-auth', () => {
  // biome-ignore lint/suspicious/noExplicitAny: test harness passthrough.
  const withAuth = (handler: any) => async (req: any, routeCtx?: any) => {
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
  return { withAuth };
});

const importCatalogItems = vi.fn();
const parseCatalogCSV = vi.fn();
const generateImportTemplate = vi.fn();
const autoDetectColumnMapping = vi.fn();
vi.mock('@/server/services/catalog-import.service', () => ({
  importCatalogItems: (...a: unknown[]) => importCatalogItems(...a),
  parseCatalogCSV: (...a: unknown[]) => parseCatalogCSV(...a),
  generateImportTemplate: (...a: unknown[]) => generateImportTemplate(...a),
  autoDetectColumnMapping: (...a: unknown[]) => autoDetectColumnMapping(...a),
}));

async function callPost(body: unknown): Promise<Response> {
  const { POST } = await import('./route');
  const req = new NextRequest('http://localhost/api/catalogs/import', {
    method: 'POST', body: JSON.stringify(body), headers: { 'content-type': 'application/json' },
  });
  return POST(req, { params: Promise.resolve({}) });
}
async function callGet(qs: string): Promise<Response> {
  const { GET } = await import('./route');
  const req = new NextRequest(`http://localhost/api/catalogs/import${qs}`);
  return GET(req, { params: Promise.resolve({}) });
}

const baseBody = { catalogId: 'cat-1', columnMapping: { code: 'code' } };

describe('POST /api/catalogs/import', () => {
  beforeEach(() => {
    importCatalogItems.mockReset();
    parseCatalogCSV.mockReset();
  });

  it('imports inline rows and returns the service result (200)', async () => {
    importCatalogItems.mockResolvedValue({ created: 1, updated: 0 });
    const res = await callPost({ ...baseBody, rows: [{ code: 'A', sortOrder: 1 }] });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ created: 1, updated: 0 });
    expect(importCatalogItems).toHaveBeenCalledWith(mockCtx, 'cat-1', expect.any(Array), expect.any(Object));
  });

  it('parses CSV when csvContent is present', async () => {
    parseCatalogCSV.mockResolvedValue({ rows: [{ code: 'A' }], errors: [], detectedColumns: ['code'] });
    importCatalogItems.mockResolvedValue({ created: 1 });
    const res = await callPost({ ...baseBody, csvContent: 'code\nA' });
    expect(res.status).toBe(200);
    expect(parseCatalogCSV).toHaveBeenCalled();
    expect((await res.json()).detectedColumns).toEqual(['code']);
  });

  it('returns 400 with parse errors on a non-dryRun CSV import', async () => {
    parseCatalogCSV.mockResolvedValue({ rows: [], errors: ['bad row'], detectedColumns: ['code'] });
    const res = await callPost({ ...baseBody, csvContent: 'code\nA', dryRun: false });
    expect(res.status).toBe(400);
    expect(importCatalogItems).not.toHaveBeenCalled();
  });

  it('→ 400 when neither csvContent nor rows are provided (.refine)', async () => {
    const res = await callPost(baseBody);
    expect(res.status).toBe(400);
  });

  it('GET ?action=template streams a CSV attachment', async () => {
    generateImportTemplate.mockReturnValue('code,label\n');
    const res = await callGet('?action=template');
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('text/csv');
    expect(res.headers.get('content-disposition')).toContain('catalog-import-template.csv');
  });
});
