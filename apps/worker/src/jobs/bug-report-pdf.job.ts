// bug-report-pdf worker — renders an HTML template via Puppeteer and uploads
// the resulting PDF to MinIO; returns a presigned 1h URL.
import { readFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { Worker } from 'bullmq';
import puppeteer from 'puppeteer';
import {
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import { redis } from '../redis';
import { prisma } from '../prisma';
import { logger } from '../logger';
import { env } from '../env';

interface BugReportPdfJobData {
  type: 'single' | 'list';
  bugReportId?: string;
  filters?: Record<string, unknown>;
  ids?: string[];
  requestedBy: string;
}

const s3 = new S3Client({
  endpoint: env.MINIO_ENDPOINT,
  region: env.MINIO_REGION,
  forcePathStyle: true,
  credentials: { accessKeyId: env.MINIO_ACCESS_KEY, secretAccessKey: env.MINIO_SECRET_KEY },
});

async function loadTemplate(name: string): Promise<string> {
  const path = resolve(process.cwd(), 'apps/worker/src/templates', name);
  return readFile(path, 'utf-8');
}

function escapeHtml(s: string | null | undefined): string {
  if (!s) return '';
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function interpolate(tpl: string, vars: Record<string, string>): string {
  return tpl.replace(/\{\{(\w+)\}\}/g, (_m, k: string) => vars[k] ?? '');
}

async function renderSingle(bugReportId: string): Promise<string> {
  const row = await prisma.bug_report.findUnique({ where: { id: bugReportId } });
  if (!row) throw new Error('bug_report_not_found');
  const tpl = await loadTemplate('bug-report-single.html');
  return interpolate(tpl, {
    id: escapeHtml(row.id),
    title: escapeHtml(row.title),
    description: escapeHtml(row.description),
    steps: escapeHtml(row.steps ?? ''),
    severity: escapeHtml(row.severity),
    priority: escapeHtml(row.priority ?? '-'),
    status: escapeHtml(row.status),
    pageUrl: escapeHtml(row.pageUrl ?? ''),
    userAgent: escapeHtml(row.userAgent ?? ''),
    createdAt: escapeHtml(row.createdAt.toISOString()),
  });
}

async function renderList(filters: Record<string, unknown>, ids: string[] | undefined): Promise<string> {
  const where: Record<string, unknown> = { ...filters };
  if (ids && ids.length > 0) where.id = { in: ids };
  const rows = await prisma.bug_report.findMany({
    where: where as never,
    orderBy: { createdAt: 'desc' },
    take: 500,
  });
  const tpl = await loadTemplate('bug-report-list.html');
  const rowsHtml = rows
    .map(
      (r) => `<tr>
<td>${escapeHtml(r.id.slice(0, 8))}</td>
<td>${escapeHtml(r.title)}</td>
<td>${escapeHtml(r.severity)}</td>
<td>${escapeHtml(r.priority ?? '-')}</td>
<td>${escapeHtml(r.status)}</td>
<td>${escapeHtml(r.createdAt.toISOString())}</td>
</tr>`,
    )
    .join('');
  return interpolate(tpl, {
    rows: rowsHtml,
    total: String(rows.length),
    generatedAt: new Date().toISOString(),
  });
}

export const bugReportPdfWorker = new Worker<BugReportPdfJobData>(
  'bug-report-pdf',
  async (job) => {
    const { type, bugReportId, filters, ids, requestedBy } = job.data;
    await job.updateProgress(10);
    const html = type === 'single' && bugReportId
      ? await renderSingle(bugReportId)
      : await renderList(filters ?? {}, ids);

    await job.updateProgress(30);

    let browser: Awaited<ReturnType<typeof puppeteer.launch>> | undefined;
    try {
      browser = await puppeteer.launch({
        headless: true,
        executablePath: process.env.CHROMIUM_PATH ?? undefined,
        args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-gpu'],
      });
      const page = await browser.newPage();
      await page.setContent(html, { waitUntil: 'load', timeout: 30_000 });
      await job.updateProgress(60);
      const pdfBuffer = await page.pdf({
        format: 'A4',
        landscape: type === 'list',
        printBackground: true,
        margin: { top: '15mm', bottom: '15mm', left: '15mm', right: '15mm' },
      });
      await browser.close();
      browser = undefined;
      await job.updateProgress(80);

      const timestamp = Date.now();
      const key = `bug-reports/exports/${type}-${timestamp}-${requestedBy}.pdf`;
      await s3.send(
        new PutObjectCommand({
          Bucket: env.MINIO_BUCKET,
          Key: key,
          Body: pdfBuffer,
          ContentType: 'application/pdf',
        }),
      );
      const url = await getSignedUrl(
        s3,
        new GetObjectCommand({ Bucket: env.MINIO_BUCKET, Key: key }),
        { expiresIn: 3600 },
      );
      await job.updateProgress(100);
      return { url, expiresAt: new Date(Date.now() + 3600_000).toISOString(), key };
    } catch (err) {
      logger.error({ err }, 'bug-report-pdf: failed');
      throw err;
    } finally {
      if (browser) await browser.close().catch(() => undefined);
    }
  },
  { connection: redis, concurrency: 1 },
);
