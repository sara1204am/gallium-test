// Tests for the report-generate worker job.
//
// BullMQ Worker, Redis, Prisma, MinIO storage (putFile), the shared Chromium
// (withPage), the @ga10/shared canvas renderers, the DOCX renderer, the PKI
// signer, the report settings, and the hub are all mocked so the test runs with
// no external dependencies. We capture the Worker handler (mocked bullmq) and
// invoke it directly with a fake `job`.
import { describe, expect, it, vi, beforeEach } from 'vitest';

// ─── Mocks (hoisted) ─────────────────────────────────────────────────────────
const redisSet = vi.fn().mockResolvedValue('OK');
vi.mock('../redis', () => ({ redis: { set: redisSet } }));
vi.mock('../logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));

const hubEmit = vi.fn();
vi.mock('../ws/hub', () => ({ hub: { emit: hubEmit } }));

// Render on a fake page: withPage(fn) calls fn with a page whose .pdf returns bytes.
const pagePdf = vi.fn().mockResolvedValue(Buffer.from('%PDF-fake'));
vi.mock('../chromium', () => ({
  withPage: vi.fn((fn: (p: unknown) => Promise<unknown>) =>
    fn({ setContent: vi.fn().mockResolvedValue(undefined), pdf: pagePdf }),
  ),
}));

// @ga10/shared canvas helpers — keep it a stub so we don't pull the real engine.
vi.mock('@ga10/shared', () => ({
  renderCanvasHtml: vi.fn(() => '<html>report</html>'),
  findSignatureField: vi.fn(() => null),
  canvasPageSizePx: vi.fn(() => ({ width: 595, height: 842 })),
}));

const renderCanvasDocx = vi.fn().mockResolvedValue(Buffer.from('docx-bytes'));
vi.mock('./report-docx-renderer', () => ({ renderCanvasDocx }));

const signGeneratedReportPdf = vi.fn();
vi.mock('./sign-report-pki', () => ({ signGeneratedReportPdf }));

vi.mock('../reports/settings', () => ({
  getReportSettings: vi.fn().mockResolvedValue({ jobTimeoutMs: 30_000, cacheTtlSeconds: 60 }),
}));

const putFile = vi.fn().mockResolvedValue(undefined);
vi.mock('../storage', () => ({ putFile }));

// Prisma model fns.
const genUpdate = vi.fn();
const templateFindUniqueOrThrow = vi.fn();
const versionFindUnique = vi.fn();
vi.mock('../prisma', () => ({
  prisma: {
    generatedReport: { update: genUpdate },
    reportTemplate: { findUniqueOrThrow: templateFindUniqueOrThrow },
    reportTemplateVersion: { findUnique: versionFindUnique },
  },
}));

// BullMQ — capture the Worker handler.
type WorkerHandler = (job: unknown) => Promise<unknown>;
const workers: Array<{ queueName: string; handler: WorkerHandler }> = [];
vi.mock('bullmq', () => ({
  Worker: vi.fn((queueName: string, handler: WorkerHandler) => {
    workers.push({ queueName, handler });
    return { on: vi.fn() };
  }),
}));

const canvas = { pages: [{ id: 'p1' }], selectedPageId: 'p1' };

const baseData = {
  generatedReportId: 'gen-1',
  templateId: 'tpl-1',
  resolvedData: { ds1: [] },
  output: 'pdf' as 'pdf' | 'docx' | 'preview',
  engine: 'backend' as const,
  userId: 'user-1',
};
const fakeJob = (data: Partial<typeof baseData> & Record<string, unknown> = {}) => ({
  id: 'job-1',
  data: { ...baseData, ...data },
  updateProgress: vi.fn().mockResolvedValue(undefined),
});

async function getHandler(): Promise<WorkerHandler> {
  await import('./report-generate.job');
  const w = workers.find((x) => x.queueName === 'report-generate');
  if (!w) throw new Error('report-generate worker not registered');
  return w.handler;
}

describe('report-generate worker', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    genUpdate.mockResolvedValue({});
    templateFindUniqueOrThrow.mockResolvedValue({
      id: 'tpl-1',
      publishedVersionId: null,
      canvasJson: canvas,
      requiresSignature: false,
      signatureReason: null,
      versions: [],
    });
    redisSet.mockResolvedValue('OK');
    pagePdf.mockResolvedValue(Buffer.from('%PDF-fake'));
  });

  it('registers a Worker for the report-generate queue', async () => {
    await getHandler();
    expect(workers.some((w) => w.queueName === 'report-generate')).toBe(true);
  });

  it('renders a PDF, uploads it, marks done, caches, and emits job:done', async () => {
    const handler = await getHandler();
    const job = fakeJob({ cacheKey: 'cache:k1' });
    await handler(job);

    expect(putFile).toHaveBeenCalledWith('reports/gen-1.pdf', expect.any(Buffer), 'application/pdf');
    const finalUpdate = genUpdate.mock.calls.at(-1)?.[0] as { data: { status: string; filePath: string; hash: string } };
    expect(finalUpdate.data.status).toBe('done');
    expect(finalUpdate.data.filePath).toBe('reports/gen-1.pdf');
    expect(finalUpdate.data.hash).toMatch(/^[0-9a-f]{64}$/); // sha256 of unsigned bytes
    // Output cache written.
    expect(redisSet).toHaveBeenCalledWith('cache:k1', expect.stringContaining('gen-1'), 'EX', 60);
    expect(hubEmit).toHaveBeenCalledWith(
      'user:user-1',
      'job:done',
      expect.objectContaining({ type: 'report-generate' }),
    );
  });

  it('renders DOCX via the docx renderer (never signed)', async () => {
    const handler = await getHandler();
    await handler(fakeJob({ output: 'docx' }));

    expect(renderCanvasDocx).toHaveBeenCalledOnce();
    expect(signGeneratedReportPdf).not.toHaveBeenCalled();
    expect(putFile).toHaveBeenCalledWith(
      'reports/gen-1.docx',
      expect.any(Buffer),
      'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
    );
  });

  it('signs the PDF in-process when the template requires a signature', async () => {
    templateFindUniqueOrThrow.mockResolvedValue({
      id: 'tpl-1',
      publishedVersionId: null,
      canvasJson: canvas,
      requiresSignature: true,
      signatureReason: 'Certification',
      versions: [],
    });
    signGeneratedReportPdf.mockResolvedValue({ signedPdf: Buffer.from('signed'), hash: 'deadbeef' });
    const handler = await getHandler();
    await handler(fakeJob());

    expect(signGeneratedReportPdf).toHaveBeenCalledOnce();
    const finalUpdate = genUpdate.mock.calls.at(-1)?.[0] as { data: { hash: string; signerUserId: string } };
    expect(finalUpdate.data.hash).toBe('deadbeef'); // the signer's hash, not a local sha256
    expect(finalUpdate.data.signerUserId).toBe('user-1');
  });

  it('throws when the template has no canvas', async () => {
    templateFindUniqueOrThrow.mockResolvedValue({
      id: 'tpl-1',
      publishedVersionId: null,
      canvasJson: null,
      requiresSignature: false,
      signatureReason: null,
      versions: [],
    });
    const handler = await getHandler();
    await expect(handler(fakeJob())).rejects.toThrow(/has no canvas/);
  });

  it('marks the report failed and emits job:error on a render error', async () => {
    pagePdf.mockRejectedValue(new Error('chromium boom'));
    const handler = await getHandler();
    await expect(handler(fakeJob())).rejects.toThrow('chromium boom');

    const finalUpdate = genUpdate.mock.calls.at(-1)?.[0] as { data: { status: string; errorMessage: string } };
    expect(finalUpdate.data.status).toBe('failed');
    expect(finalUpdate.data.errorMessage).toBe('chromium boom');
    expect(hubEmit).toHaveBeenCalledWith(
      'user:user-1',
      'job:error',
      expect.objectContaining({ type: 'report-generate' }),
    );
  });
});
