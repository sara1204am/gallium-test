/**
 * Tests for POST /api/reports/generate/public — P0-3 hardening.
 *
 * Focus:
 *  - watermark: when publicConfig.showWatermark is true, the engine fn is
 *    called with a `watermark` render option.
 *  - hiddenFields: elements whose id is in publicConfig.hiddenFields must NOT
 *    appear in the canvas passed to the engine.
 *  - captcha gate: when publicConfig.requireCaptcha is true and no captcha
 *    token is sent, the route returns 400.
 *
 * The engine, prisma, redis, rate-limit, datasource-resolver and storage are
 * all mocked at the boundary so the test is fast and deterministic.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('@/server/reports/engine/frontend-engine', () => ({
  generatePdfBuffer: vi.fn(async () => Buffer.from('%PDF-mock')),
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

vi.mock('@/server/reports/datasource-resolver', () => ({
  resolveDatasource: vi.fn(async () => [{ a: 1 }]),
}));

vi.mock('@/server/storage/storage', () => ({
  storage: {
    presign: vi.fn(async () => 'https://signed'),
    put: vi.fn(async (key: string) => ({ key, etag: 'etag' })),
  },
}));

import { POST } from './route';
import { generatePdfBuffer } from '@/server/reports/engine/frontend-engine';
import { prisma } from '@/server/prisma';
import { storage } from '@/server/storage/storage';

const engine = generatePdfBuffer as unknown as ReturnType<typeof vi.fn>;
const storagePut = storage.put as unknown as ReturnType<typeof vi.fn>;
const pt = prisma.reportTemplate as unknown as { findFirst: ReturnType<typeof vi.fn> };
const gr = prisma.generatedReport as unknown as {
  create: ReturnType<typeof vi.fn>;
  update: ReturnType<typeof vi.fn>;
};

const TEMPLATE_ID = '11111111-1111-1111-1111-111111111111';

interface PublicConfigInput {
  isPublic?: boolean;
  showWatermark?: boolean;
  requireCaptcha?: boolean;
  hiddenFields?: string[];
}

// AI: any allowed because Prisma's `parameters` is a Json field and the test
// supplies arbitrary ParameterDef shapes for validation.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function buildTemplate(publicConfig: PublicConfigInput, parameters: any[] = []) {
  return {
    id: TEMPLATE_ID,
    slug: 'demo-public',
    isPublished: true,
    publicConfig: { isPublic: true, ...publicConfig },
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
              elements: [
                { id: 'visible-el', type: 'text', x: 0, y: 0, w: 10, h: 10, locked: false, visible: true, props: { text: 'hi' } },
                { id: 'secret-el', type: 'text', x: 0, y: 0, w: 10, h: 10, locked: false, visible: true, props: { text: 'ssn' } },
              ],
            },
          ],
        },
      },
    ],
  };
}

function req(body: unknown): NextRequest {
  return new NextRequest('http://localhost/api/reports/generate/public', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}

beforeEach(() => {
  vi.clearAllMocks();
  gr.create.mockResolvedValue({ id: 'gen-1' });
  gr.update.mockResolvedValue({});
});

describe('POST /api/reports/generate/public — P0-3', () => {
  it('passes watermark to the engine when showWatermark is true', async () => {
    pt.findFirst.mockResolvedValue(buildTemplate({ showWatermark: true }));

    const res = await POST(req({ templateId: TEMPLATE_ID, params: {} }));
    expect(res.status).toBe(200);

    expect(engine).toHaveBeenCalledOnce();
    const opts = engine.mock.calls[0]![2];
    expect(opts?.watermark).toBeTruthy();
  });

  it('does NOT pass watermark to the engine when showWatermark is false', async () => {
    pt.findFirst.mockResolvedValue(buildTemplate({ showWatermark: false }));

    const res = await POST(req({ templateId: TEMPLATE_ID, params: {} }));
    expect(res.status).toBe(200);

    const opts = engine.mock.calls[0]![2];
    expect(opts?.watermark).toBeFalsy();
  });

  it('strips elements whose id is in hiddenFields before rendering', async () => {
    pt.findFirst.mockResolvedValue(buildTemplate({ hiddenFields: ['secret-el'] }));

    const res = await POST(req({ templateId: TEMPLATE_ID, params: {} }));
    expect(res.status).toBe(200);

    const canvas = engine.mock.calls[0]![0] as {
      pages: { elements: { id: string }[] }[];
    };
    const ids = canvas.pages.flatMap((p) => p.elements.map((e) => e.id));
    expect(ids).toContain('visible-el');
    expect(ids).not.toContain('secret-el');
  });

  it('returns 400 when requireCaptcha is true and no captcha token is sent', async () => {
    pt.findFirst.mockResolvedValue(buildTemplate({ requireCaptcha: true }));

    const res = await POST(req({ templateId: TEMPLATE_ID, params: {} }));
    expect(res.status).toBe(400);
    expect(engine).not.toHaveBeenCalled();
  });

  it('allows generation when requireCaptcha is true and a captcha token is sent', async () => {
    pt.findFirst.mockResolvedValue(buildTemplate({ requireCaptcha: true }));

    const res = await POST(req({ templateId: TEMPLATE_ID, params: {}, captchaToken: 'tok-123' }));
    expect(res.status).toBe(200);
    expect(engine).toHaveBeenCalledOnce();
  });
});

describe('POST /api/reports/generate/public — P0-6 param validation', () => {
  it('returns 400 when a declared string param is sent as a number', async () => {
    pt.findFirst.mockResolvedValue(
      buildTemplate({}, [{ name: 'beneficiaryId', type: 'string', required: true }]),
    );

    const res = await POST(req({ templateId: TEMPLATE_ID, params: { beneficiaryId: 123 } }));
    expect(res.status).toBe(400);
    expect(engine).not.toHaveBeenCalled();
  });

  it('returns 400 when an undeclared extra param is sent (strict reject-unknown)', async () => {
    pt.findFirst.mockResolvedValue(
      buildTemplate({}, [{ name: 'beneficiaryId', type: 'string', required: true }]),
    );

    const res = await POST(
      req({ templateId: TEMPLATE_ID, params: { beneficiaryId: 'b1', evil: 'x' } }),
    );
    expect(res.status).toBe(400);
    expect(engine).not.toHaveBeenCalled();
  });

  it('allows a valid payload matching the declared params', async () => {
    pt.findFirst.mockResolvedValue(
      buildTemplate({}, [{ name: 'beneficiaryId', type: 'string', required: true }]),
    );

    const res = await POST(req({ templateId: TEMPLATE_ID, params: { beneficiaryId: 'b1' } }));
    expect(res.status).toBe(200);
    expect(engine).toHaveBeenCalledOnce();
  });

  it('accepts an empty params object when the template declares no parameters', async () => {
    pt.findFirst.mockResolvedValue(buildTemplate({}, []));

    const res = await POST(req({ templateId: TEMPLATE_ID, params: {} }));
    expect(res.status).toBe(200);
    expect(engine).toHaveBeenCalledOnce();
  });
});

describe('POST /api/reports/generate/public — P0-7 upload buffer', () => {
  it('uploads the generated buffer via storage.put before recording filePath', async () => {
    pt.findFirst.mockResolvedValue(buildTemplate({}));

    const res = await POST(req({ templateId: TEMPLATE_ID, params: {} }));
    expect(res.status).toBe(200);

    // The buffer the engine produced must have been uploaded.
    expect(storagePut).toHaveBeenCalledOnce();
    const putArgs = storagePut.mock.calls[0]!;
    const s3Key = putArgs[0] as string;
    const uploadedBuffer = putArgs[1] as Buffer;
    expect(s3Key).toBe('reports/gen-1.pdf');
    expect(Buffer.isBuffer(uploadedBuffer)).toBe(true);
    expect(uploadedBuffer.toString()).toBe('%PDF-mock');

    // filePath is only written after a successful put.
    const putOrder = storagePut.mock.invocationCallOrder[0]!;
    const filePathUpdateCall = gr.update.mock.calls.find(
      (c) => (c[0] as { data?: { filePath?: string } }).data?.filePath === s3Key,
    );
    expect(filePathUpdateCall).toBeTruthy();
    const updateOrder = gr.update.mock.invocationCallOrder[gr.update.mock.calls.indexOf(filePathUpdateCall!)]!;
    expect(putOrder).toBeLessThan(updateOrder);
  });
});
