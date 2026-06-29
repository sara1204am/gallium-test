import { describe, it, expect, vi, beforeEach } from 'vitest';
import { z } from 'zod';
import type { AccessClaims } from '@/server/auth/jwt';

// report-generate.service orchestrates a large pipeline. We mock every direct
// dependency at the boundary (testing.md) and assert the SERVICE'S control flow:
// not-found, param-validation error, output-cache fast path, the synchronous
// frontend render (storage + done), local mode, the render-failure path, the
// backend-queue path, and getJobStatus.

const h = vi.hoisted(() => ({
  reportTemplate: { findFirst: vi.fn() },
  generatedReport: { create: vi.fn(), update: vi.fn(), findFirst: vi.fn() },
  loadGenerationSource: vi.fn(),
  effectiveTemplateParameters: vi.fn(),
  buildParamsValidator: vi.fn(),
  coerceParams: vi.fn(),
  isParamsMap: vi.fn(),
  resolveTemplateData: vi.fn(),
  selectEngine: vi.fn(),
  resolveCanvasForRender: vi.fn(),
  translateCanvasLabels: vi.fn(),
  generatePdfBuffer: vi.fn(),
  generateDocx: vi.fn(),
  readReportCache: vi.fn(),
  writeReportCache: vi.fn(),
  reportCacheKey: vi.fn(() => 'cache-key'),
  getReportSettings: vi.fn(),
  safeGetMessages: vi.fn(),
  storagePut: vi.fn(),
  queueAdd: vi.fn(),
  queueGetJob: vi.fn(),
}));

vi.mock('@/server/prisma', () => ({
  prisma: { reportTemplate: h.reportTemplate, generatedReport: h.generatedReport },
}));
vi.mock('@/server/redis', () => ({ redis: {} }));
vi.mock('@/server/reports/load-generation-source', () => ({ loadGenerationSource: h.loadGenerationSource }));
vi.mock('@/server/reports/template-parameters', () => ({ effectiveTemplateParameters: h.effectiveTemplateParameters }));
vi.mock('@/server/reports/params-validator', () => ({ buildParamsValidator: h.buildParamsValidator, coerceParams: h.coerceParams }));
vi.mock('@/server/reports/params-shape', () => ({ isParamsMap: h.isParamsMap }));
vi.mock('@/server/reports/resolve-template-data', () => ({ resolveTemplateData: h.resolveTemplateData }));
vi.mock('@/server/reports/engine/engine-selector', () => ({ selectEngine: h.selectEngine }));
vi.mock('@/server/reports/engine/resolve-canvas', () => ({ resolveCanvasForRender: h.resolveCanvasForRender }));
vi.mock('@/server/reports/engine/frontend-engine', () => ({ generatePdfBuffer: h.generatePdfBuffer }));
vi.mock('@/server/reports/engine/docx-engine', () => ({ generateDocx: h.generateDocx }));
vi.mock('@/server/reports/report-cache', () => ({
  readReportCache: h.readReportCache, writeReportCache: h.writeReportCache, reportCacheKey: h.reportCacheKey,
}));
vi.mock('@/server/reports/settings/get-settings', () => ({ getReportSettings: h.getReportSettings }));
vi.mock('@/server/reports/locale-messages', () => ({ safeGetMessages: h.safeGetMessages }));
vi.mock('@/server/storage/storage', () => ({ storage: { put: h.storagePut } }));
vi.mock('@/server/queues/report-generate.queue', () => ({
  reportGenerateQueue: { add: h.queueAdd, getJob: h.queueGetJob },
}));
vi.mock('@ga10/shared', () => ({ translateCanvasLabels: h.translateCanvasLabels }));

import { generateReport, getJobStatus, type GenerateReportInput } from './report-generate.service';
import { NotFoundError, ValidationError } from '@/server/http/errors';

const claims = { sub: 'u1', email: 'u@e.com', roles: ['viewer'] } as unknown as AccessClaims;

const baseInput: GenerateReportInput = {
  templateId: 't1', params: {}, output: 'pdf', engine: 'auto', local: false, draft: false,
};

const emptyCanvas = { pages: [{ elements: [] }], header: undefined, footer: undefined };

function defaultSrc(over: Record<string, unknown> = {}) {
  return {
    datasources: [], parameters: [], requiresSignature: false, signatureReason: null,
    templateVersionId: 'v1', canvasJson: emptyCanvas, ...over,
  };
}

beforeEach(() => {
  for (const m of Object.values(h)) if (typeof m === 'function' && 'mockReset' in m) (m as ReturnType<typeof vi.fn>).mockReset();
  // Nested prisma model mocks are objects, not top-level functions — reset them too.
  h.reportTemplate.findFirst.mockReset();
  h.generatedReport.create.mockReset();
  h.generatedReport.update.mockReset();
  h.generatedReport.findFirst.mockReset();

  h.reportTemplate.findFirst.mockResolvedValue({ id: 't1', ownerId: 'owner', isPublished: true });
  h.loadGenerationSource.mockResolvedValue(defaultSrc());
  h.effectiveTemplateParameters.mockReturnValue([]);
  h.buildParamsValidator.mockReturnValue({ parse: vi.fn() });
  h.isParamsMap.mockReturnValue(false);
  h.coerceParams.mockReturnValue({});
  h.resolveTemplateData.mockResolvedValue({});
  h.selectEngine.mockReturnValue('frontend');
  h.resolveCanvasForRender.mockResolvedValue(emptyCanvas);
  h.translateCanvasLabels.mockReturnValue(emptyCanvas);
  h.safeGetMessages.mockResolvedValue({});
  h.generatePdfBuffer.mockResolvedValue(Buffer.from('PDF'));
  h.generateDocx.mockResolvedValue(Buffer.from('DOCX'));
  h.readReportCache.mockResolvedValue(null);
  h.writeReportCache.mockResolvedValue(undefined);
  h.reportCacheKey.mockReturnValue('cache-key');
  h.getReportSettings.mockResolvedValue({ maxJobRetries: 3 });
  h.storagePut.mockResolvedValue(undefined);
  h.generatedReport.create.mockResolvedValue({ id: 'gr1' });
  h.generatedReport.update.mockResolvedValue({});
  h.queueAdd.mockResolvedValue({ id: 'job-1' });
});

describe('generateReport — guards', () => {
  it('throws NotFoundError when the template is not visible to the caller', async () => {
    h.reportTemplate.findFirst.mockResolvedValue(null);
    await expect(generateReport(claims, baseInput)).rejects.toBeInstanceOf(NotFoundError);
  });

  it('maps a ZodError from param validation to ValidationError(invalid_params)', async () => {
    h.buildParamsValidator.mockReturnValue({
      parse: () => { throw new z.ZodError([{ code: 'custom', path: [], message: 'bad' }]); },
    });
    await expect(generateReport(claims, baseInput)).rejects.toMatchObject({
      constructor: ValidationError,
      details: expect.objectContaining({ code: 'invalid_params' }),
    });
  });

  it('owner can generate an unpublished draft (draft:true) — loads the draft source', async () => {
    h.reportTemplate.findFirst.mockResolvedValue({ id: 't1', ownerId: 'u1', isPublished: false });
    await generateReport(claims, { ...baseInput, draft: true });
    expect(h.loadGenerationSource).toHaveBeenCalledWith(expect.anything(), expect.anything(), true);
  });
});

describe('generateReport — output cache fast path', () => {
  it('returns the cached report without resolving datasources or rendering', async () => {
    h.readReportCache.mockResolvedValue({ generatedReportId: 'cached-gr', hash: 'abc' });
    const res = await generateReport(claims, baseInput);
    expect(res).toMatchObject({ ok: true, status: 200, payload: { generatedReportId: 'cached-gr', cached: true } });
    expect(h.resolveTemplateData).not.toHaveBeenCalled();
    expect(h.generatedReport.create).not.toHaveBeenCalled();
  });
});

describe('generateReport — synchronous frontend render', () => {
  it('renders a PDF, stores it, marks the report done, and caches the key', async () => {
    const res = await generateReport(claims, baseInput);
    expect(res).toMatchObject({ ok: true, status: 200, payload: { generatedReportId: 'gr1', engine: 'frontend' } });
    expect(h.storagePut).toHaveBeenCalledWith('reports/gr1.pdf', expect.any(Buffer), 'application/pdf');
    expect(h.generatedReport.update).toHaveBeenCalledWith(expect.objectContaining({
      where: { id: 'gr1' }, data: expect.objectContaining({ status: 'done', filePath: 'reports/gr1.pdf' }),
    }));
    expect(h.writeReportCache).toHaveBeenCalled();
    // hash is a sha256 hex of the rendered buffer
    expect((res as { payload: { hash: string } }).payload.hash).toMatch(/^[0-9a-f]{64}$/);
  });

  it('renders DOCX via the docx engine for output:docx', async () => {
    await generateReport(claims, { ...baseInput, output: 'docx' });
    expect(h.generateDocx).toHaveBeenCalled();
    expect(h.generatePdfBuffer).not.toHaveBeenCalled();
    expect(h.storagePut).toHaveBeenCalledWith('reports/gr1.docx', expect.any(Buffer), expect.stringContaining('wordprocessingml'));
  });

  it('local mode returns inline base64 bytes and stores nothing', async () => {
    const res = await generateReport(claims, { ...baseInput, local: true });
    expect(h.storagePut).not.toHaveBeenCalled();
    expect(res).toMatchObject({
      ok: true, status: 200,
      payload: { local: true, contentBase64: Buffer.from('PDF').toString('base64'), contentType: 'application/pdf' },
    });
  });

  it('returns ok:false generation_failed (and marks failed) when rendering throws', async () => {
    h.generatePdfBuffer.mockRejectedValue(new Error('render boom'));
    const res = await generateReport(claims, baseInput);
    expect(res).toMatchObject({ ok: false, status: 500, code: 'generation_failed', message: 'render boom' });
    expect(h.generatedReport.update).toHaveBeenCalledWith(expect.objectContaining({
      data: { status: 'failed' },
    }));
  });
});

describe('generateReport — backend queue path', () => {
  it('queues a job (202) with the settings retry count when the backend engine is selected', async () => {
    h.selectEngine.mockReturnValue('backend');
    h.getReportSettings.mockResolvedValue({ maxJobRetries: 7 });
    const res = await generateReport(claims, baseInput);
    expect(res).toMatchObject({ ok: true, status: 202, payload: { jobId: 'job-1', engine: 'backend' } });
    expect(h.queueAdd).toHaveBeenCalledWith('generate', expect.objectContaining({ generatedReportId: 'gr1' }), { attempts: 7 });
    expect(h.generatedReport.update).toHaveBeenCalledWith(expect.objectContaining({ data: { jobId: 'job-1' } }));
    expect(h.storagePut).not.toHaveBeenCalled();
  });
});

describe('getJobStatus', () => {
  it('throws NotFoundError when no report tracks the job', async () => {
    h.generatedReport.findFirst.mockResolvedValue(null);
    await expect(getJobStatus('missing')).rejects.toBeInstanceOf(NotFoundError);
  });

  it('joins the persisted row with the live BullMQ job state/progress', async () => {
    h.generatedReport.findFirst.mockResolvedValue({ id: 'gr1', status: 'done', hash: 'abc', errorMessage: null, engine: 'backend' });
    h.queueGetJob.mockResolvedValue({ getState: vi.fn().mockResolvedValue('completed'), progress: 100 });
    const res = await getJobStatus('job-1');
    expect(res).toMatchObject({ jobId: 'job-1', generatedReportId: 'gr1', status: 'done', jobState: 'completed', progress: 100, hash: 'abc' });
  });

  it('reports null jobState/progress when the BullMQ job is gone', async () => {
    h.generatedReport.findFirst.mockResolvedValue({ id: 'gr1', status: 'failed', hash: null, errorMessage: 'x', engine: 'backend' });
    h.queueGetJob.mockResolvedValue(null);
    const res = await getJobStatus('job-1');
    expect(res).toMatchObject({ jobState: null, progress: null, error: 'x', hash: null });
  });
});
