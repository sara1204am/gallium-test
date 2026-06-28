import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

const mockLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() };
const batchFindUnique = vi.fn();
const mockCtx = {
  requestId: 'r', ip: '127.0.0.1', redis: {}, logger: mockLogger,
  prisma: { data_import_batch: { findUnique: (...a: unknown[]) => batchFindUnique(...a) } },
};

vi.mock('@/server/http/context', () => ({
  buildContext: vi.fn(() => mockCtx),
  extractIp: vi.fn(() => '127.0.0.1'),
}));

vi.mock('@/server/http/with-auth', () => {
  const claims = { sub: 'user-1', email: 'staff@example.com', roles: ['admin'], officeIds: ['o1'] };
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

const enforce = vi.fn();
vi.mock('@/server/auth/acl', () => ({ enforce: (...a: unknown[]) => enforce(...a) }));

const storageGet = vi.fn();
vi.mock('@/server/storage', () => ({ storage: { get: (...a: unknown[]) => storageGet(...a) } }));

const detectFileFormat = vi.fn();
const parseCsvFile = vi.fn();
const parseXlsxFile = vi.fn();
vi.mock('@/server/services/data-import-parser.service', () => ({
  detectFileFormat: (...a: unknown[]) => detectFileFormat(...a),
  parseCsvFile: (...a: unknown[]) => parseCsvFile(...a),
  parseXlsxFile: (...a: unknown[]) => parseXlsxFile(...a),
}));

const discoverEntityFields = vi.fn();
vi.mock('@/server/services/data-import-autodiscovery.service', () => ({
  discoverEntityFields: (...a: unknown[]) => discoverEntityFields(...a),
}));

const generateQualityReport = vi.fn();
vi.mock('@/server/services/data-import-ai-quality.service', () => ({
  generateQualityReport: (...a: unknown[]) => generateQualityReport(...a),
}));

const BATCH_ID = 'batch-1';
const params = Promise.resolve({ batchId: BATCH_ID });

async function callPost(): Promise<Response> {
  const { POST } = await import('./route');
  return POST(
    new NextRequest(`http://localhost/api/admin/import/${BATCH_ID}/quality`, { method: 'POST' }),
    { params },
  );
}

function freshBatch() {
  return { id: BATCH_ID, userId: 'user-1', entityType: 'beneficiary', fileKeyParent: 'k', fileName: 'f.csv' };
}

async function* oneChunk() { yield Buffer.from('a,b\n1,2'); }

describe('POST /api/admin/import/[batchId]/quality', () => {
  beforeEach(() => {
    batchFindUnique.mockReset().mockResolvedValue(freshBatch());
    enforce.mockReset().mockResolvedValue(true);
    storageGet.mockReset().mockResolvedValue(oneChunk());
    detectFileFormat.mockReset().mockReturnValue('csv');
    parseCsvFile.mockReset().mockResolvedValue({ rows: [{ a: 1 }] });
    parseXlsxFile.mockReset().mockResolvedValue({ rows: [] });
    discoverEntityFields.mockReset().mockReturnValue([{ key: 'a' }]);
    generateQualityReport.mockReset().mockResolvedValue({ score: 0.9 });
  });

  it('returns the AI quality report (200)', async () => {
    const res = await callPost();
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ score: 0.9 });
    expect(parseCsvFile).toHaveBeenCalled();
  });

  it('returns 404 when the batch is missing', async () => {
    batchFindUnique.mockResolvedValueOnce(null);
    expect((await callPost()).status).toBe(404);
  });

  it('returns 403 when the caller is not the owner', async () => {
    batchFindUnique.mockResolvedValueOnce({ ...freshBatch(), userId: 'someone-else' });
    expect((await callPost()).status).toBe(403);
  });

  it('returns 403 when Casbin denies write', async () => {
    enforce.mockResolvedValueOnce(false);
    expect((await callPost()).status).toBe(403);
    expect(generateQualityReport).not.toHaveBeenCalled();
  });

  it('maps an unexpected service error to 500', async () => {
    generateQualityReport.mockRejectedValueOnce(new Error('ai down'));
    expect((await callPost()).status).toBe(500);
  });
});
