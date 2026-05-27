import { Worker } from 'bullmq';
import puppeteer from 'puppeteer';
import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { redis } from '../redis';
import { prisma } from '../prisma';
import { logger } from '../logger';
import { env } from '../env';

interface PdfJobData {
  type: 'single' | 'list';
  bugReportId?: string;
  filters?: Record<string, unknown>;
  requestedBy: string;
}

const s3 = new S3Client({
  endpoint: env.MINIO_ENDPOINT,
  region: env.MINIO_REGION,
  forcePathStyle: true,
  credentials: { accessKeyId: env.MINIO_ACCESS_KEY, secretAccessKey: env.MINIO_SECRET_KEY },
});

function formatDate(d: Date | string): string {
  return new Date(d).toLocaleDateString('es-CL', {
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function esc(s: unknown): string {
  return String(s ?? '').replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;');
}

function renderSingleReportHtml(report: {
  id: string;
  title: string;
  description: string;
  steps: string | null;
  severity: string;
  priority: string | null;
  status: string;
  pageUrl: string | null;
  createdAt: Date | string;
  comments: Array<{
    content: string;
    createdAt: Date | string;
    user: { firstName: string | null; lastName: string | null };
  }>;
  history: Array<{
    fromStatus: string;
    toStatus: string;
    createdAt: Date | string;
    user: { firstName: string | null; lastName: string | null };
  }>;
  assignments: Array<{
    assigneeEmail: string;
    assigneeName: string | null;
    assignedAt: Date | string;
  }>;
}): string {
  const commentsRows = report.comments
    .map(
      (c) =>
        `<tr><td>${esc(c.user.firstName ?? c.user.lastName ?? 'Unknown')}</td><td>${esc(c.content)}</td><td>${formatDate(c.createdAt)}</td></tr>`,
    )
    .join('');

  const historyRows = report.history
    .map(
      (h) =>
        `<tr><td>${esc(h.user.firstName ?? h.user.lastName ?? 'Unknown')}</td><td>${esc(h.fromStatus)} → ${esc(h.toStatus)}</td><td>${formatDate(h.createdAt)}</td></tr>`,
    )
    .join('');

  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8">
  <title>Bug Report — ${esc(report.title)}</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; font-size: 13px; color: #1a1a1a; line-height: 1.5; padding: 20px; }
    .header { display: flex; justify-content: space-between; align-items: flex-start; border-bottom: 2px solid #e2e8f0; padding-bottom: 16px; margin-bottom: 20px; }
    h1 { font-size: 22px; margin: 0 0 8px 0; }
    .meta { display: flex; gap: 12px; flex-wrap: wrap; }
    .badge { display: inline-block; padding: 2px 10px; border-radius: 12px; font-size: 11px; font-weight: 600; text-transform: uppercase; }
    .badge-open { background: #dbeafe; color: #1e40af; }
    .badge-closed { background: #dcfce7; color: #166534; }
    .badge-low { background: #f0fdf4; color: #15803d; }
    .badge-medium { background: #fef9c3; color: #854d0e; }
    .badge-high { background: #fed7aa; color: #9a3412; }
    .badge-critical { background: #fee2e2; color: #991b1b; }
    h2 { font-size: 16px; margin: 24px 0 8px; border-bottom: 1px solid #e2e8f0; padding-bottom: 4px; }
    table { width: 100%; border-collapse: collapse; margin-top: 8px; }
    th, td { border: 1px solid #e2e8f0; padding: 6px 10px; text-align: left; font-size: 12px; }
    th { background: #f8fafc; font-weight: 600; }
    .kpi { display: inline-block; background: #f1f5f9; padding: 8px 16px; border-radius: 8px; margin: 4px; }
    .kpi-value { font-size: 24px; font-weight: 700; }
    .kpi-label { font-size: 11px; color: #64748b; text-transform: uppercase; }
  </style>
</head>
<body>
  <div class="header">
    <div>
      <h1>Bug Report: ${esc(report.title)}</h1>
      <div class="meta">
        <span><strong>ID:</strong> ${esc(report.id)}</span>
        <span><strong>Date:</strong> ${formatDate(report.createdAt)}</span>
        <span class="badge badge-${report.status}">${esc(report.status)}</span>
        <span class="badge badge-${report.priority ?? 'medium'}">${esc(report.priority ?? 'medium')}</span>
        <span><strong>Severity:</strong> ${esc(report.severity)}</span>
        ${report.pageUrl ? `<span><strong>URL:</strong> ${esc(report.pageUrl)}</span>` : ''}
      </div>
    </div>
  </div>

  <h2>Description</h2>
  <p>${esc(report.description)}</p>

  ${report.steps ? `<h2>Steps to Reproduce</h2><pre style="white-space:pre-wrap;background:#f8fafc;padding:12px;border-radius:6px;font-size:12px;">${esc(report.steps)}</pre>` : ''}

  <h2>Status History</h2>
  <table>
    <thead><tr><th>User</th><th>Change</th><th>Date</th></tr></thead>
    <tbody>${historyRows || '<tr><td colspan="3">No history</td></tr>'}</tbody>
  </table>

  <h2>Comments</h2>
  <table>
    <thead><tr><th>User</th><th>Comment</th><th>Date</th></tr></thead>
    <tbody>${commentsRows || '<tr><td colspan="3">No comments</td></tr>'}</tbody>
  </table>

  <h2>Assignments</h2>
  <table>
    <thead><tr><th>Assignee</th><th>Email</th><th>Date</th></tr></thead>
    <tbody>${
      report.assignments
        .map((a) => `<tr><td>${esc(a.assigneeName ?? '—')}</td><td>${esc(a.assigneeEmail)}</td><td>${formatDate(a.assignedAt)}</td></tr>`)
        .join('') || '<tr><td colspan="3">No assignments</td></tr>'
    }</tbody>
  </table>
</body>
</html>`;
}

function renderListReportHtml(reports: Array<{
  title: string;
  severity: string;
  priority: string | null;
  status: string;
  createdAt: Date | string;
  assigneeName?: string | null;
}>): string {
  const openCount = reports.filter((r) => r.status === 'open').length;
  const closedCount = reports.filter((r) => r.status === 'closed').length;
  const criticalCount = reports.filter((r) => r.priority === 'critical').length;

  const rows = reports
    .map(
      (r) =>
        `<tr>
          <td>${esc(r.title)}</td>
          <td>${esc(r.severity)}</td>
          <td><span class="badge badge-${r.priority ?? 'medium'}">${esc(r.priority ?? 'medium')}</span></td>
          <td><span class="badge badge-${r.status}">${esc(r.status)}</span></td>
          <td>${formatDate(r.createdAt)}</td>
          <td>${esc(r.assigneeName ?? '—')}</td>
        </tr>`,
    )
    .join('');

  return `<!DOCTYPE html>
<html lang="es">
<head>
  <meta charset="UTF-8">
  <title>Bug Reports Export</title>
  <style>
    body { font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif; font-size: 13px; color: #1a1a1a; line-height: 1.5; padding: 20px; }
    h1 { font-size: 22px; margin: 0 0 16px 0; }
    .kpi-row { display: flex; gap: 12px; margin-bottom: 20px; }
    .kpi { background: #f1f5f9; padding: 12px 20px; border-radius: 8px; text-align: center; min-width: 100px; }
    .kpi-value { font-size: 24px; font-weight: 700; }
    .kpi-label { font-size: 11px; color: #64748b; text-transform: uppercase; }
    table { width: 100%; border-collapse: collapse; margin-top: 8px; }
    th, td { border: 1px solid #e2e8f0; padding: 6px 10px; text-align: left; font-size: 12px; }
    th { background: #f8fafc; font-weight: 600; }
    .badge { display: inline-block; padding: 2px 10px; border-radius: 12px; font-size: 11px; font-weight: 600; text-transform: uppercase; }
    .badge-open { background: #dbeafe; color: #1e40af; }
    .badge-closed { background: #dcfce7; color: #166534; }
    .badge-low { background: #f0fdf4; color: #15803d; }
    .badge-medium { background: #fef9c3; color: #854d0e; }
    .badge-high { background: #fed7aa; color: #9a3412; }
    .badge-critical { background: #fee2e2; color: #991b1b; }
  </style>
</head>
<body>
  <h1>Bug Reports Export</h1>
  <div class="kpi-row">
    <div class="kpi"><div class="kpi-value">${reports.length}</div><div class="kpi-label">Total</div></div>
    <div class="kpi"><div class="kpi-value">${openCount}</div><div class="kpi-label">Open</div></div>
    <div class="kpi"><div class="kpi-value">${closedCount}</div><div class="kpi-label">Closed</div></div>
    <div class="kpi"><div class="kpi-value">${criticalCount}</div><div class="kpi-label">Critical</div></div>
  </div>
  <table>
    <thead><tr><th>Title</th><th>Severity</th><th>Priority</th><th>Status</th><th>Date</th><th>Assignee</th></tr></thead>
    <tbody>${rows}</tbody>
  </table>
</body>
</html>`;
}

async function generatePdf(html: string): Promise<Buffer> {
  const browser = await puppeteer.launch({
    headless: true,
    executablePath: process.env.CHROMIUM_PATH ?? undefined,
    args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-gpu'],
  });

  try {
    const page = await browser.newPage();
    await page.setContent(html, { waitUntil: 'load', timeout: 30_000 });
    return Buffer.from(await page.pdf({
      format: 'A4',
      printBackground: true,
      margin: { top: '16mm', bottom: '16mm', left: '12mm', right: '12mm' },
    }));
  } finally {
    await browser.close();
  }
}

export const bugReportPdfWorker = new Worker<PdfJobData>(
  'bug-report-pdf',
  async (job) => {
    const { type, bugReportId, requestedBy } = job.data;

    if (type === 'single') {
      if (!bugReportId) throw new Error('bugReportId required for single PDF');

      await job.updateProgress(5);

      const report = await prisma.bug_report.findUnique({
        where: { id: bugReportId },
        include: {
          comments: {
            orderBy: { createdAt: 'asc' },
            include: { user: { select: { firstName: true, lastName: true } } },
          },
          history: {
            orderBy: { createdAt: 'desc' },
            take: 50,
            include: { user: { select: { firstName: true, lastName: true } } },
          },
          assignments: {
            include: { assignedBy: { select: { firstName: true, lastName: true } } },
          },
        },
      });

      if (!report) throw new Error(`Bug report not found: ${bugReportId}`);

      await job.updateProgress(20);

      const html = renderSingleReportHtml({
        id: report.id,
        title: report.title,
        description: report.description,
        steps: report.steps,
        severity: report.severity,
        priority: report.priority,
        status: report.status,
        pageUrl: report.pageUrl,
        createdAt: report.createdAt,
        comments: report.comments,
        history: report.history as Array<{
          fromStatus: string;
          toStatus: string;
          createdAt: Date | string;
          user: { firstName: string | null; lastName: string | null };
        }>,
        assignments: report.assignments.map((a) => ({
          assigneeEmail: a.assigneeEmail,
          assigneeName: a.assigneeName,
          assignedAt: a.assignedAt,
        })),
      });

      await job.updateProgress(40);

      const pdfBuffer = await generatePdf(html);

      await job.updateProgress(70);

      const storageKey = `bug-reports/pdf/single/${bugReportId}-${Date.now()}.pdf`;
      await s3.send(
        new PutObjectCommand({
          Bucket: env.MINIO_BUCKET,
          Key: storageKey,
          Body: pdfBuffer,
          ContentType: 'application/pdf',
        }),
      );

      await job.updateProgress(90);

      await job.updateProgress(100);

      job.log(`PDF generated for bug report ${bugReportId} (${pdfBuffer.length} bytes)`);
      logger.info({ jobId: job.id, bugReportId, storageKey }, 'bug-report-pdf: single report done');

      return { storageKey };
    }

    // List mode — export filtered reports as PDF table.
    await job.updateProgress(5);

    const where: Record<string, unknown> = { duplicateOf: null };
    const filters = job.data.filters;
    if (filters) {
      if (typeof filters.status === 'string') where.status = filters.status;
      if (typeof filters.severity === 'string') where.severity = filters.severity;
      if (typeof filters.priority === 'string') where.priority = filters.priority;
    }

    const reports = await prisma.bug_report.findMany({
      where,
      take: 500,
      orderBy: { createdAt: 'desc' },
      include: {
        assignments: { select: { assigneeName: true } },
      },
    });

    const listData = reports.map((r) => ({
      title: r.title,
      severity: r.severity,
      priority: r.priority,
      status: r.status,
      createdAt: r.createdAt,
      assigneeName: r.assignments[0]?.assigneeName ?? null,
    }));

    await job.updateProgress(40);

    const html = renderListReportHtml(listData);
    const pdfBuffer = await generatePdf(html);

    await job.updateProgress(70);

    const storageKey = `bug-reports/pdf/list/${Date.now()}.pdf`;
    await s3.send(
      new PutObjectCommand({
        Bucket: env.MINIO_BUCKET,
        Key: storageKey,
        Body: pdfBuffer,
        ContentType: 'application/pdf',
      }),
    );

      await job.updateProgress(90);

      await job.updateProgress(100);

      job.log(`List PDF generated with ${reports.length} reports`);
      logger.info(
        { jobId: job.id, reportCount: reports.length, storageKey },
        'bug-report-pdf: list report done',
      );

      return { storageKey, count: reports.length };
  },
  { connection: redis, concurrency: 1 },
);

bugReportPdfWorker.on('failed', (job, err) => {
  logger.error({ err, jobId: job?.id }, 'bug-report-pdf job failed');
});
