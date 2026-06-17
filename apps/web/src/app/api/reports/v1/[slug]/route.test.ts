/**
 * Tests for GET/POST /api/reports/v1/[slug] (Report-as-API).
 *
 * Focus:
 *  - P0-6: incoming params (query string) must be validated against the
 *    template's declared `parameters` (ParameterDef[]) before resolving
 *    datasources. Wrong-typed / undeclared params → 400.
 *  - P0-7: the generated PDF buffer must be uploaded via storage.put BEFORE
 *    the DB row records `filePath` (so later downloads resolve a real object).
 *
 * verifyApiKey, prisma, redis, rate-limit, engine, datasource resolution,
 * queue and storage are mocked at the boundary.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('@/server/services/report-api-key.service', () => ({
  verifyApiKey: vi.fn(async () => ({ keyRecord: { id: 'key-1', rateLimit: 100 } })),
}));

vi.mock('@/server/prisma', () => {
  const reportTemplate = { findFirst: vi.fn() };
  const generatedReport = { create: vi.fn(), update: vi.fn() };
  return { prisma: { reportTemplate, generatedReport } };
});

vi.mock('@/server/redis', () => ({ redis: {} }));

vi.mock('@/server/http/rate-limit', () => ({
  consumeRateLimit: vi.fn(async () => undefined),
}));

vi.mock('@/server/reports/engine/engine-selector', () => ({
  selectEngine: vi.fn(() => 'frontend'),
}));

vi.mock('@/server/reports/engine/frontend-engine', () => ({
  generatePdfBuffer: vi.fn(async () => Buffer.from('%PDF-mock')),
}));

vi.mock('@/server/reports/datasource-resolver', () => ({
  resolveDatasource: vi.fn(async () => [{ a: 1 }]),
}));

vi.mock('@/server/queues/report-generate.queue', () => ({
  reportGenerateQueue: { add: vi.fn(async () => ({ id: 'job-1' })) },
}));

vi.mock('@/server/storage/storage', () => ({
  storage: {
    presign: vi.fn(async () => 'https://signed'),
    put: vi.fn(async (key: string) => ({ key, etag: 'etag' })),
  },
}));

import { GET } from './route';
import { prisma } from '@/server/prisma';
import { resolveDatasource } from '@/server/reports/datasource-resolver';
import { storage } from '@/server/storage/storage';

const pt = prisma.reportTemplate as unknown as { findFirst: ReturnType<typeof vi.fn> };
const gr = prisma.generatedReport as unknown as {
  create: ReturnType<typeof vi.fn>;
  update: ReturnType<typeof vi.fn>;
};
const resolve = resolveDatasource as unknown as ReturnType<typeof vi.fn>;
const storagePut = storage.put as unknown as ReturnType<typeof vi.fn>;

// AI: any allowed because Prisma's `parameters` is a Json field and the test
// supplies arbitrary ParameterDef shapes for validation.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function buildTemplate(parameters: any[] = []) {
  return {
    id: 'tmpl-1',
    slug: 'demo',
    isPublished: true,
    parameters,
    datasources: [{ id: 'ds1', type: 'static', config: {} }],
    versions: [
      {
        canvasJson: {
          schemaVersion: 1,
          pages: [
            {
              id: 'p1',
              size: 'A4',
              orientation: 'portrait',
              margins: { top: 0, right: 0, bottom: 0, left: 0 },
              elements: [],
            },
          ],
        },
      },
    ],
  };
}

function req(query = ''): NextRequest {
  return new NextRequest(`http://localhost/api/reports/v1/demo${query}`, {
    method: 'GET',
    headers: { 'x-api-key': 'sk_test' },
  });
}
const ctx = { params: Promise.resolve({ slug: 'demo' }) };

beforeEach(() => {
  vi.clearAllMocks();
  gr.create.mockResolvedValue({ id: 'gen-1' });
  gr.update.mockResolvedValue({});
});

describe('GET /api/reports/v1/[slug] — P0-6 param validation', () => {
  it('returns 400 when a declared number param is sent as a non-numeric string', async () => {
    pt.findFirst.mockResolvedValue(buildTemplate([{ name: 'year', type: 'number', required: true }]));

    const res = await GET(req('?year=notanumber'), ctx);
    expect(res.status).toBe(400);
    expect(resolve).not.toHaveBeenCalled();
  });

  it('returns 400 when an undeclared extra query param is sent (strict reject-unknown)', async () => {
    pt.findFirst.mockResolvedValue(buildTemplate([{ name: 'beneficiaryId', type: 'string', required: true }]));

    const res = await GET(req('?beneficiaryId=b1&evil=x'), ctx);
    expect(res.status).toBe(400);
    expect(resolve).not.toHaveBeenCalled();
  });

  it('allows a valid query matching the declared params', async () => {
    pt.findFirst.mockResolvedValue(buildTemplate([{ name: 'beneficiaryId', type: 'string', required: true }]));

    const res = await GET(req('?beneficiaryId=b1'), ctx);
    expect(res.status).toBe(200);
    expect(resolve).toHaveBeenCalledOnce();
  });

  it('accepts no query params when the template declares no parameters', async () => {
    pt.findFirst.mockResolvedValue(buildTemplate([]));

    const res = await GET(req(''), ctx);
    expect(res.status).toBe(200);
  });
});

describe('GET /api/reports/v1/[slug] — P0-7 upload buffer', () => {
  it('uploads the generated buffer via storage.put before recording filePath', async () => {
    pt.findFirst.mockResolvedValue(buildTemplate([]));

    const res = await GET(req(''), ctx);
    expect(res.status).toBe(200);

    expect(storagePut).toHaveBeenCalledOnce();
    const putArgs = storagePut.mock.calls[0]!;
    const s3Key = putArgs[0] as string;
    const uploadedBuffer = putArgs[1] as Buffer;
    expect(s3Key).toBe('reports/gen-1.pdf');
    expect(Buffer.isBuffer(uploadedBuffer)).toBe(true);
    expect(uploadedBuffer.toString()).toBe('%PDF-mock');

    // filePath is written only after a successful put.
    const filePathUpdateCall = gr.update.mock.calls.find(
      (c) => (c[0] as { data?: { filePath?: string } }).data?.filePath === s3Key,
    );
    expect(filePathUpdateCall).toBeTruthy();
    const putOrder = storagePut.mock.invocationCallOrder[0]!;
    const updateOrder = gr.update.mock.invocationCallOrder[gr.update.mock.calls.indexOf(filePathUpdateCall!)]!;
    expect(putOrder).toBeLessThan(updateOrder);
  });
});
