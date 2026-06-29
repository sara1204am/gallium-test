// Tests for the bug-report-pdf worker job.
//
// BullMQ Worker, Redis, Prisma, the shared Chromium (withPage), the S3 client +
// presigner, and the template file reads are all mocked so the test runs with no
// external dependencies. We capture the Worker handler (mocked bullmq) and invoke
// it directly with a fake `job`.
import { describe, expect, it, vi, beforeEach } from 'vitest';

// ─── Mocks (hoisted) ─────────────────────────────────────────────────────────
vi.mock('../redis', () => ({ redis: {} }));
vi.mock('../logger', () => ({ logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() } }));
vi.mock('../env', () => ({
  env: {
    MINIO_ENDPOINT: 'http://minio:9000',
    MINIO_REGION: 'us-east-1',
    MINIO_ACCESS_KEY: 'a',
    MINIO_SECRET_KEY: 's',
    MINIO_BUCKET: 'ga10',
  },
}));

// Template loader — avoid touching the filesystem; the interpolation is exercised.
vi.mock('node:fs/promises', () => ({
  readFile: vi.fn().mockResolvedValue('<html>{{title}} {{rows}}{{total}}</html>'),
}));

// Render on a fake page.
const pagePdf = vi.fn().mockResolvedValue(Buffer.from('%PDF-fake'));
vi.mock('../chromium', () => ({
  withPage: vi.fn((fn: (p: unknown) => Promise<unknown>) =>
    fn({ setContent: vi.fn().mockResolvedValue(undefined), pdf: pagePdf }),
  ),
}));

// S3 client + commands + presigner.
const s3Send = vi.fn();
vi.mock('@aws-sdk/client-s3', () => ({
  S3Client: vi.fn(() => ({ send: s3Send })),
  GetObjectCommand: vi.fn((input) => ({ _cmd: 'get', input })),
  PutObjectCommand: vi.fn((input) => ({ _cmd: 'put', input })),
}));
const getSignedUrl = vi.fn().mockResolvedValue('https://minio/signed-url');
vi.mock('@aws-sdk/s3-request-presigner', () => ({ getSignedUrl }));

// Prisma.
const bugFindUnique = vi.fn();
const bugFindMany = vi.fn();
vi.mock('../prisma', () => ({
  prisma: { bug_report: { findUnique: bugFindUnique, findMany: bugFindMany } },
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

const fakeJob = (data: Record<string, unknown>) => ({
  id: 'job-1',
  data,
  updateProgress: vi.fn().mockResolvedValue(undefined),
});

async function getHandler(): Promise<WorkerHandler> {
  await import('./bug-report-pdf.job');
  const w = workers.find((x) => x.queueName === 'bug-report-pdf');
  if (!w) throw new Error('bug-report-pdf worker not registered');
  return w.handler;
}

const bugRow = {
  id: 'bug-0123456789',
  title: 'Crash on save',
  description: 'It crashes',
  steps: 'open\nclick',
  screenshotKey: null,
  recordingKey: null,
  severity: 'high',
  priority: 'critical',
  status: 'open',
  pageUrl: 'https://app/forms',
  userAgent: 'UA',
  createdAt: new Date('2026-06-27T00:00:00Z'),
};

describe('bug-report-pdf worker', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    bugFindUnique.mockResolvedValue(bugRow);
    bugFindMany.mockResolvedValue([bugRow]);
    s3Send.mockResolvedValue({});
    pagePdf.mockResolvedValue(Buffer.from('%PDF-fake'));
    getSignedUrl.mockResolvedValue('https://minio/signed-url');
  });

  it('registers a Worker for the bug-report-pdf queue', async () => {
    await getHandler();
    expect(workers.some((w) => w.queueName === 'bug-report-pdf')).toBe(true);
  });

  it('renders a single bug report, uploads it, and returns a presigned url', async () => {
    const handler = await getHandler();
    const result = (await handler(
      fakeJob({ type: 'single', bugReportId: 'bug-0123456789', requestedBy: 'admin-1' }),
    )) as { url: string; key: string; expiresAt: string };

    expect(bugFindUnique).toHaveBeenCalledWith({ where: { id: 'bug-0123456789' } });
    // Upload (Put) then presign (Get) both routed through S3Client.send / getSignedUrl.
    expect(s3Send).toHaveBeenCalled();
    expect(getSignedUrl).toHaveBeenCalledOnce();
    expect(result.url).toBe('https://minio/signed-url');
    expect(result.key).toMatch(/^bug-reports\/exports\/single-\d+-admin-1\.pdf$/);
  });

  it('renders a list export (landscape) from findMany', async () => {
    const handler = await getHandler();
    const result = (await handler(
      fakeJob({ type: 'list', filters: { status: 'open' }, requestedBy: 'admin-1' }),
    )) as { key: string };

    expect(bugFindMany).toHaveBeenCalled();
    expect(pagePdf).toHaveBeenCalledWith(expect.objectContaining({ landscape: true }));
    expect(result.key).toMatch(/^bug-reports\/exports\/list-\d+-admin-1\.pdf$/);
  });

  it('throws when a single bug report is not found', async () => {
    bugFindUnique.mockResolvedValue(null);
    const handler = await getHandler();
    await expect(
      handler(fakeJob({ type: 'single', bugReportId: 'missing', requestedBy: 'admin-1' })),
    ).rejects.toThrow('bug_report_not_found');
  });

  it('re-throws when the S3 upload fails', async () => {
    s3Send.mockRejectedValue(new Error('s3 down'));
    const handler = await getHandler();
    await expect(
      handler(fakeJob({ type: 'single', bugReportId: 'bug-0123456789', requestedBy: 'admin-1' })),
    ).rejects.toThrow('s3 down');
  });
});
