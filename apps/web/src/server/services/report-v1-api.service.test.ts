import { beforeEach, describe, expect, it, vi } from 'vitest';
import { z } from 'zod';

const { prismaMock } = vi.hoisted(() => ({
  prismaMock: {
    reportTemplate: { findFirst: vi.fn() },
    generatedReport: { create: vi.fn(), update: vi.fn() },
  },
}));
vi.mock('@/server/prisma', () => ({ prisma: prismaMock }));
vi.mock('@/server/redis', () => ({ redis: {} }));

const verifyApiKey = vi.fn();
vi.mock('@/server/services/report-api-key.service', () => ({
  verifyApiKey: (...a: unknown[]) => verifyApiKey(...a),
}));

const consumeRateLimit = vi.fn();
vi.mock('@/server/http/rate-limit', () => ({
  consumeRateLimit: (...a: unknown[]) => consumeRateLimit(...a),
}));

const resolveDatasource = vi.fn();
vi.mock('@/server/reports/datasource-resolver', () => ({
  resolveDatasource: (...a: unknown[]) => resolveDatasource(...a),
}));

const selectEngine = vi.fn();
vi.mock('@/server/reports/engine/engine-selector', () => ({
  selectEngine: (...a: unknown[]) => selectEngine(...a),
}));

const generatePdfBuffer = vi.fn();
vi.mock('@/server/reports/engine/frontend-engine', () => ({
  generatePdfBuffer: (...a: unknown[]) => generatePdfBuffer(...a),
}));

vi.mock('@/server/reports/locale-messages', () => ({ safeGetMessages: vi.fn().mockResolvedValue({}) }));
vi.mock('@ga10/shared', () => ({ translateCanvasLabels: (c: unknown) => c }));

const storagePut = vi.fn();
vi.mock('@/server/storage/storage', () => ({ storage: { put: (...a: unknown[]) => storagePut(...a) } }));

const queueAdd = vi.fn();
vi.mock('@/server/queues/report-generate.queue', () => ({
  reportGenerateQueue: { add: (...a: unknown[]) => queueAdd(...a) },
}));

const buildParamsValidator = vi.fn();
vi.mock('@/server/reports/params-validator', () => ({
  buildParamsValidator: (...a: unknown[]) => buildParamsValidator(...a),
}));

import { renderV1Report, enqueueV1Report } from './report-v1-api.service';
import { NotFoundError, ValidationError } from '@/server/http/errors';

const keyRecord = { id: 'key1', allowedSlugs: ['rep'], rateLimit: 60, expiresAt: null };

function canvas(elements: { type: string }[] = []) {
  return { pages: [{ elements }] };
}

function template(over: Record<string, unknown> = {}) {
  return {
    id: 'tpl1',
    requiresSignature: false,
    signatureReason: null,
    parameters: [],
    datasources: [{ id: 'ds1' }],
    versions: [{
      id: 'v1',
      parameters: null,
      datasources: null,
      canvasJson: canvas(),
      requiresSignature: false,
      signatureReason: null,
    }],
    ...over,
  };
}

beforeEach(() => {
  vi.clearAllMocks();
  verifyApiKey.mockResolvedValue({ keyRecord });
  buildParamsValidator.mockReturnValue(z.any());
  resolveDatasource.mockResolvedValue([{ a: 1 }]);
  selectEngine.mockReturnValue('frontend');
  generatePdfBuffer.mockResolvedValue(Buffer.from('pdf-bytes'));
  prismaMock.generatedReport.create.mockResolvedValue({ id: 'gr1' });
  prismaMock.generatedReport.update.mockResolvedValue({});
  queueAdd.mockResolvedValue({ id: 'job1' });
});

describe('renderV1Report', () => {
  it('throws NotFound when the slug has no published template', async () => {
    prismaMock.reportTemplate.findFirst.mockResolvedValue(null);
    await expect(renderV1Report('fk', 'rep', {})).rejects.toBeInstanceOf(NotFoundError);
    expect(consumeRateLimit).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ name: 'report-api-v1' }), 'key1');
  });

  it('throws NotFound when the template has no version', async () => {
    prismaMock.reportTemplate.findFirst.mockResolvedValue(template({ versions: [] }));
    await expect(renderV1Report('fk', 'rep', {})).rejects.toMatchObject({ code: 'no_template_version' });
  });

  it('maps a Zod param failure to invalid_params', async () => {
    prismaMock.reportTemplate.findFirst.mockResolvedValue(template());
    buildParamsValidator.mockReturnValue(z.object({ year: z.number() }));
    await expect(renderV1Report('fk', 'rep', { year: 'nope' })).rejects.toMatchObject({
      constructor: ValidationError, details: expect.objectContaining({ code: 'invalid_params' }),
    });
  });

  it('maps a datasource Zod error to invalid_params', async () => {
    prismaMock.reportTemplate.findFirst.mockResolvedValue(template());
    resolveDatasource.mockRejectedValue(new z.ZodError([]));
    await expect(renderV1Report('fk', 'rep', {})).rejects.toMatchObject({ details: expect.objectContaining({ code: 'invalid_params' }) });
  });

  it('renders inline + uploads to storage for the frontend engine', async () => {
    prismaMock.reportTemplate.findFirst.mockResolvedValue(template());
    const res = await renderV1Report('fk', 'rep', {});
    expect(res.kind).toBe('pdf');
    if (res.kind !== 'pdf') throw new Error('unreachable');
    expect(res.reportId).toBe('gr1');
    expect(res.hash).toMatch(/^[0-9a-f]{64}$/);
    expect(storagePut).toHaveBeenCalledWith('reports/gr1.pdf', expect.any(Buffer), 'application/pdf');
    expect(prismaMock.generatedReport.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: 'done', filePath: 'reports/gr1.pdf' }) }),
    );
  });

  it('enqueues a backend job + records the jobId when routed to backend', async () => {
    prismaMock.reportTemplate.findFirst.mockResolvedValue(template({
      versions: [{ id: 'v1', parameters: null, datasources: null, canvasJson: canvas([{ type: 'chart' }]), requiresSignature: true, signatureReason: 'r' }],
    }));
    selectEngine.mockReturnValue('backend');
    const res = await renderV1Report('fk', 'rep', {});
    expect(res).toMatchObject({ kind: 'async', jobId: 'job1', generatedReportId: 'gr1' });
    expect(queueAdd).toHaveBeenCalledWith('generate', expect.objectContaining({ engine: 'backend', requiresSignature: true }));
    expect(generatePdfBuffer).not.toHaveBeenCalled();
  });
});

describe('enqueueV1Report', () => {
  it('always enqueues a backend job for the given output', async () => {
    prismaMock.reportTemplate.findFirst.mockResolvedValue(template());
    selectEngine.mockReturnValue('backend');
    const res = await enqueueV1Report('fk', 'rep', {}, 'docx');
    expect(res).toEqual({ jobId: 'job1', generatedReportId: 'gr1' });
    expect(queueAdd).toHaveBeenCalledWith('generate', expect.objectContaining({ output: 'docx', engine: 'backend' }));
    expect(prismaMock.generatedReport.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: { jobId: 'job1' } }),
    );
  });

  it('rate-limits under the async bucket', async () => {
    prismaMock.reportTemplate.findFirst.mockResolvedValue(template());
    await enqueueV1Report('fk', 'rep', {}, 'pdf');
    expect(consumeRateLimit).toHaveBeenCalledWith(expect.anything(), expect.objectContaining({ name: 'report-api-v1-async' }), 'key1');
  });

  it('rejects invalid params before resolving datasources', async () => {
    prismaMock.reportTemplate.findFirst.mockResolvedValue(template());
    buildParamsValidator.mockReturnValue(z.object({ x: z.number() }));
    await expect(enqueueV1Report('fk', 'rep', { x: 'bad' }, 'pdf')).rejects.toMatchObject({ details: expect.objectContaining({ code: 'invalid_params' }) });
    expect(resolveDatasource).not.toHaveBeenCalled();
  });

  it('throws NotFound when the template is missing', async () => {
    prismaMock.reportTemplate.findFirst.mockResolvedValue(null);
    await expect(enqueueV1Report('fk', 'rep', {}, 'pdf')).rejects.toBeInstanceOf(NotFoundError);
  });
});
