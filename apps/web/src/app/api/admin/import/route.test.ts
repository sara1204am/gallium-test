import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';
import type { RequestContext } from '@/server/http/context';

// ── harness mocks (mirrors app/api/**/route.test.ts) ──────────────────────────
const mockLogger = { info: vi.fn(), warn: vi.fn(), error: vi.fn(), child: vi.fn().mockReturnThis() };
const prisma = {
  data_import_batch: { create: vi.fn() },
  data_import_row: { createMany: vi.fn() },
};
const mockCtx = {
  requestId: 'test-request-id', ip: '127.0.0.1', prisma, redis: {}, logger: mockLogger,
} as unknown as RequestContext;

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

const enforce = vi.fn();
vi.mock('@/server/auth/acl', () => ({ enforce: (...a: unknown[]) => enforce(...a) }));

const storage = { put: vi.fn(), get: vi.fn() };
vi.mock('@/server/storage', () => ({ storage }));

const parseCsvFile = vi.fn();
const parseXlsxFile = vi.fn();
const detectFileFormat = vi.fn();
vi.mock('@/server/services/data-import-parser.service', () => ({
  parseCsvFile: (...a: unknown[]) => parseCsvFile(...a),
  parseXlsxFile: (...a: unknown[]) => parseXlsxFile(...a),
  detectFileFormat: (...a: unknown[]) => detectFileFormat(...a),
}));

const aiMapColumns = vi.fn();
vi.mock('@/server/services/data-import-mapper.service', () => ({
  aiMapColumns: (...a: unknown[]) => aiMapColumns(...a),
}));

const discoverEntityFields = vi.fn();
const discoverImportableModelNames = vi.fn();
vi.mock('@/server/services/data-import-autodiscovery.service', () => ({
  discoverEntityFields: (...a: unknown[]) => discoverEntityFields(...a),
  discoverImportableModelNames: (...a: unknown[]) => discoverImportableModelNames(...a),
}));

const listBatchesForUser = vi.fn();
vi.mock('@/server/services/data-import-history.service', () => ({
  listBatchesForUser: (...a: unknown[]) => listBatchesForUser(...a),
}));

async function callGet(qs = ''): Promise<Response> {
  const { GET } = await import('./route');
  return GET(new NextRequest(`http://localhost/api/admin/import${qs}`), { params: Promise.resolve({}) });
}

async function callPost(form: FormData): Promise<Response> {
  const { POST } = await import('./route');
  return POST(new NextRequest('http://localhost/api/admin/import', { method: 'POST', body: form }), {
    params: Promise.resolve({}),
  });
}

describe('GET /api/admin/import (history)', () => {
  beforeEach(() => {
    enforce.mockReset().mockResolvedValue(true);
    listBatchesForUser.mockReset().mockResolvedValue({ rows: [{ id: 'b1' }], nextCursor: 'c1' });
  });

  it('returns batches (200) and calls the service with parsed query', async () => {
    const res = await callGet('?entityType=office&limit=10');
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ batches: [{ id: 'b1' }], nextCursor: 'c1' });
    expect(listBatchesForUser).toHaveBeenCalledWith(
      mockCtx,
      'user-1',
      expect.objectContaining({ entityType: 'office', limit: 10 }),
    );
  });

  it('rejects an invalid query (limit > 100) with 400', async () => {
    const res = await callGet('?limit=999');
    expect(res.status).toBe(400);
    expect(listBatchesForUser).not.toHaveBeenCalled();
  });

  it('maps an ACL denial to 403', async () => {
    enforce.mockResolvedValue(false);
    expect((await callGet()).status).toBe(403);
    expect(listBatchesForUser).not.toHaveBeenCalled();
  });
});

describe('POST /api/admin/import (upload)', () => {
  beforeEach(() => {
    enforce.mockReset().mockResolvedValue(true);
    discoverImportableModelNames.mockReset().mockReturnValue(['beneficiary']);
    discoverEntityFields.mockReset().mockReturnValue([{ name: 'email', type: 'string' }]);
    detectFileFormat.mockReset().mockReturnValue('csv');
    parseCsvFile.mockReset().mockResolvedValue({
      rows: [{ email: 'a@b.com' }], columns: ['email'], total: 1,
    });
    aiMapColumns.mockReset().mockResolvedValue({ email: 'email' });
    storage.put.mockReset().mockResolvedValue(undefined);
    prisma.data_import_batch.create.mockReset().mockResolvedValue({
      id: 'batch-1', level: 'SINGLE', parentEntityType: null, childEntityType: null,
    });
    prisma.data_import_row.createMany.mockReset().mockResolvedValue({ count: 1 });
  });

  function uploadForm(): FormData {
    const fd = new FormData();
    fd.set('entityType', 'beneficiary');
    fd.set('file', new File(['email\na@b.com'], 'upload.csv', { type: 'text/csv' }));
    return fd;
  }

  it('parses, persists the batch+rows and returns 201', async () => {
    const res = await callPost(uploadForm());
    expect(res.status).toBe(201);
    const body = await res.json();
    expect(body.batchId).toBe('batch-1');
    expect(body.mapping).toEqual({ email: 'email' });
    expect(prisma.data_import_batch.create).toHaveBeenCalled();
    expect(prisma.data_import_row.createMany).toHaveBeenCalled();
    expect(storage.put).toHaveBeenCalled();
  });

  it('rejects an unsupported entity with 400', async () => {
    discoverImportableModelNames.mockReturnValue(['office']); // 'beneficiary' not importable
    const res = await callPost(uploadForm());
    expect(res.status).toBe(400);
    expect(prisma.data_import_batch.create).not.toHaveBeenCalled();
  });

  it('maps an ACL write denial to 403', async () => {
    enforce.mockResolvedValue(false);
    expect((await callPost(uploadForm())).status).toBe(403);
    expect(prisma.data_import_batch.create).not.toHaveBeenCalled();
  });

  it('rejects an empty file (no file, no key) with 400', async () => {
    const fd = new FormData();
    fd.set('entityType', 'beneficiary');
    const res = await callPost(fd);
    expect(res.status).toBe(400);
  });
});
