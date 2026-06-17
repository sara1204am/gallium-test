/**
 * Tests for POST /api/reports/generate.
 *
 * Focus (P0-6): the route MUST validate the incoming `params` against the
 * template's declared `parameters` (ParameterDef[]) via buildParamsValidator
 * BEFORE resolving datasources. A wrong-typed or undeclared param -> 400; a
 * valid payload passes through to generation.
 *
 * withAuth, prisma, redis, rate-limit, engine, datasource resolution, queue and
 * storage are all mocked at the boundary so the test is fast and deterministic.
 */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { NextRequest } from 'next/server';

vi.mock('@/server/http/with-auth', () => {
  const requireAuth = vi.fn().mockResolvedValue({ sub: 'user-1', email: 'a@b.com', roles: ['admin'], officeIds: [] });
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const withAuth = (handler: any) => async (req: any, routeCtx?: any) => {
    const { fromHttpError } = await import('@/server/http/response');
    const { HttpError, ValidationError } = await import('@/server/http/errors');
    const { ZodError } = await import('zod');
    try {
      const claims = await requireAuth(req);
      const params = routeCtx?.params ? await routeCtx.params : {};
      return await handler({ req, ctx: {}, claims, params });
    } catch (e) {
      if (e instanceof ZodError) return fromHttpError(new ValidationError(e.flatten()));
      if (e instanceof HttpError) return fromHttpError(e);
      return Response.json({ error: { code: 'internal' } }, { status: 500 });
    }
  };
  return { requireAuth, withAuth };
});

vi.mock('@/server/prisma', () => {
  const reportTemplate = { findFirst: vi.fn() };
  const generatedReport = { create: vi.fn(), update: vi.fn() };
  return { prisma: { reportTemplate, generatedReport } };
});

vi.mock('@/server/redis', () => ({ redis: {} }));

// The generation pipeline consults the reports-module settings (output-cache TTL,
// signer-name policy, job retries) via `getReportSettings`, which reads
// `prisma.reportSettings`. Mock the accessor at the boundary so the handler never
// hits the DB/Redis for settings (testing.md: "no DB, no network. Mock at the
// boundary") and the cache-enabled check resolves deterministically.
vi.mock('@/server/reports/settings/get-settings', () => ({
  getReportSettings: vi.fn(async () => ({
    cacheTtlSeconds: 0,
    maxJobRetries: 3,
    signerNameMode: 'locked',
    defaultSignReason: null,
    pkiOrgName: 'Test',
    pkiCountry: 'BO',
  })),
}));

vi.mock('@/server/http/rate-limit', () => ({
  consumeRateLimit: vi.fn(async () => undefined),
}));

vi.mock('@/server/reports/engine/engine-selector', () => ({
  selectEngine: vi.fn(() => 'frontend'),
}));

vi.mock('@/server/reports/engine/frontend-engine', () => ({
  generatePdfBuffer: vi.fn(async () => Buffer.from('%PDF-mock')),
}));

vi.mock('@/server/reports/engine/docx-engine', () => ({
  generateDocx: vi.fn(async () => Buffer.from('DOCX-mock')),
}));

vi.mock('@/server/reports/resolve-template-data', () => ({
  resolveTemplateData: vi.fn(async () => ({ ds1: [{ a: 1 }] })),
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

import { POST } from './route';
import { prisma } from '@/server/prisma';
import { resolveTemplateData } from '@/server/reports/resolve-template-data';
import { generatePdfBuffer } from '@/server/reports/engine/frontend-engine';
import { storage } from '@/server/storage/storage';

const pt = prisma.reportTemplate as unknown as { findFirst: ReturnType<typeof vi.fn> };
const gr = prisma.generatedReport as unknown as {
  create: ReturnType<typeof vi.fn>;
  update: ReturnType<typeof vi.fn>;
};
const resolve = resolveTemplateData as unknown as ReturnType<typeof vi.fn>;
const engine = generatePdfBuffer as unknown as ReturnType<typeof vi.fn>;

const TEMPLATE_ID = 'tmpl-1';

// AI: any allowed because Prisma's `parameters` is a Json field and the test
// supplies arbitrary ParameterDef shapes for validation.
// eslint-disable-next-line @typescript-eslint/no-explicit-any
function buildTemplate(parameters: any[] = []) {
  return {
    id: TEMPLATE_ID,
    isPublished: true,
    parameters,
    datasources: [{ id: 'ds1', type: 'static', config: {} }],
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
  };
}

function req(body: unknown): NextRequest {
  return new NextRequest('http://localhost/api/reports/generate', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(body),
  });
}
const ctx = { params: Promise.resolve({}) };

beforeEach(() => {
  vi.clearAllMocks();
  gr.create.mockResolvedValue({ id: 'gen-1' });
  gr.update.mockResolvedValue({});
});

describe('POST /api/reports/generate - P0-6 param validation', () => {
  it('returns 400 when a declared string param is sent as a number', async () => {
    pt.findFirst.mockResolvedValue(buildTemplate([{ name: 'beneficiaryId', type: 'string', required: true }]));

    const res = await POST(req({ templateId: TEMPLATE_ID, params: { beneficiaryId: 123 } }), ctx);
    expect(res.status).toBe(400);
    // Validation must run BEFORE datasource resolution.
    expect(resolve).not.toHaveBeenCalled();
  });

  it('returns 400 when an undeclared extra param is sent (strict reject-unknown)', async () => {
    pt.findFirst.mockResolvedValue(buildTemplate([{ name: 'beneficiaryId', type: 'string', required: true }]));

    const res = await POST(req({ templateId: TEMPLATE_ID, params: { beneficiaryId: 'b1', evil: 'x' } }), ctx);
    expect(res.status).toBe(400);
    expect(resolve).not.toHaveBeenCalled();
  });

  it('allows a valid payload matching the declared params', async () => {
    pt.findFirst.mockResolvedValue(buildTemplate([{ name: 'beneficiaryId', type: 'string', required: true }]));

    const res = await POST(req({ templateId: TEMPLATE_ID, params: { beneficiaryId: 'b1' } }), ctx);
    expect(res.status).toBe(200);
    expect(resolve).toHaveBeenCalledOnce();
    expect(engine).toHaveBeenCalledOnce();
  });

  it('accepts an empty params object when the template declares no parameters', async () => {
    pt.findFirst.mockResolvedValue(buildTemplate([]));

    const res = await POST(req({ templateId: TEMPLATE_ID, params: {} }), ctx);
    expect(res.status).toBe(200);
    expect(resolve).toHaveBeenCalledOnce();
  });

  it('validates per-datasource params slices when params is a ParamsMap', async () => {
    pt.findFirst.mockResolvedValue(buildTemplate([{ name: 'beneficiaryId', type: 'string', required: true }]));

    // ParamsMap keyed by datasource id, with a wrong-typed inner value.
    const res = await POST(
      req({ templateId: TEMPLATE_ID, params: { ds1: { beneficiaryId: 123 } } }),
      ctx,
    );
    expect(res.status).toBe(400);
    expect(resolve).not.toHaveBeenCalled();
  });
});

describe('POST /api/reports/generate - P1-7 local (isLocal) generation', () => {
  const put = storage.put as unknown as ReturnType<typeof vi.fn>;

  it('records an isLocal report, skips storage, and returns the bytes inline', async () => {
    pt.findFirst.mockResolvedValue(buildTemplate([]));

    const res = await POST(req({ templateId: TEMPLATE_ID, params: {}, local: true }), ctx);
    expect(res.status).toBe(200);
    const body = await res.json() as { local?: boolean; contentBase64?: string };
    expect(body.local).toBe(true);
    expect(typeof body.contentBase64).toBe('string');

    // The created row is flagged isLocal and no object is uploaded to storage.
    expect(gr.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ isLocal: true }),
    }));
    expect(put).not.toHaveBeenCalled();
    // The history row carries the hash but NO filePath.
    expect(gr.update).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ filePath: null, status: 'done' }),
    }));
  });

  it('persists to storage (not local) for a normal frontend generation', async () => {
    pt.findFirst.mockResolvedValue(buildTemplate([]));

    const res = await POST(req({ templateId: TEMPLATE_ID, params: {} }), ctx);
    expect(res.status).toBe(200);
    expect(put).toHaveBeenCalledOnce();
    expect(gr.create).toHaveBeenCalledWith(expect.objectContaining({
      data: expect.objectContaining({ isLocal: false }),
    }));
  });
});

