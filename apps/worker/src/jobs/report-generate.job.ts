import { Worker } from 'bullmq';
import crypto from 'node:crypto';
import puppeteer from 'puppeteer';
import { redis } from '../redis';
import { logger } from '../logger';
import { hub } from '../ws/hub';
import { prisma } from '../prisma';
import { putFile } from '../storage';
import { env } from '../env';

// Mirrors ReportJobData from apps/web/src/server/queues/report-generate.queue.ts.
// Kept local so the worker has no cross-app import path dependency.
interface ReportJobData {
  generatedReportId: string;
  templateId: string;
  resolvedData: Record<string, unknown[]>;
  output: 'pdf' | 'docx' | 'preview';
  engine: 'auto' | 'frontend' | 'backend';
  userId: string;
}

// Simplified CanvasState/CanvasElement types for the worker — mirrors @ga10/shared but avoids the import
interface ElementStyle {
  fontSize?: number;
  fontWeight?: string;
  color?: string;
  backgroundColor?: string;
  textAlign?: string;
}
interface CanvasElement {
  id: string;
  type: string;
  x: number;
  y: number;
  w: number;
  h: number;
  visible: boolean;
  binding?: string;
  props: Record<string, unknown>;
  style?: ElementStyle;
}
interface CanvasPage {
  size: string;
  orientation: string;
  margins: { top: number; right: number; bottom: number; left: number };
  elements: CanvasElement[];
}
interface CanvasState {
  pages: CanvasPage[];
  theme?: { primaryColor?: string; fontFamily?: string };
}

const PAGE_SIZES: Record<string, [number, number]> = {
  A3: [841.89, 1190.55],
  A4: [595.28, 841.89],
  A5: [419.53, 595.28],
  Letter: [612, 792],
  Legal: [612, 1008],
};

function resolveBinding(binding: string, dsId: string | undefined, data: Record<string, unknown[]>): string {
  const firstRow = dsId ? (data[dsId]?.[0] as Record<string, unknown> | undefined) : undefined;
  const source = firstRow ?? {};
  const val = binding
    .split('.')
    .reduce<unknown>(
      (obj, key) =>
        obj != null && typeof obj === 'object' ? (obj as Record<string, unknown>)[key] : undefined,
      source,
    );
  return val != null ? String(val) : '';
}

function elementToHtml(el: CanvasElement, data: Record<string, unknown[]>): string {
  if (!el.visible) return '';
  const s = el.style ?? {};
  const css = [
    `position:absolute`,
    `left:${el.x}px`,
    `top:${el.y}px`,
    `width:${el.w}px`,
    `height:${el.h}px`,
    s.fontSize != null ? `font-size:${s.fontSize}px` : '',
    s.fontWeight === 'bold' ? 'font-weight:bold' : '',
    s.color ? `color:${s.color}` : '',
    s.backgroundColor ? `background-color:${s.backgroundColor}` : '',
    s.textAlign ? `text-align:${s.textAlign}` : '',
  ]
    .filter(Boolean)
    .join(';');

  const dsId = el.props['datasourceId'] as string | undefined;
  const text = el.binding
    ? resolveBinding(el.binding, dsId, data)
    : String(el.props['text'] ?? el.props['content'] ?? '');

  switch (el.type) {
    case 'text':
    case 'page-number':
      return `<div style="${css}">${text}</div>`;
    case 'image': {
      const url = String(el.props['url'] ?? el.props['src'] ?? '');
      return `<img style="${css}" src="${url}" alt="" />`;
    }
    case 'shape':
      return `<div style="${css};border:${s.fontSize ?? 1}px solid ${s.color ?? '#000'}"></div>`;
    case 'table': {
      const rows = (dsId ? data[dsId] : undefined) as Record<string, unknown>[] | undefined
        ?? (el.props['rows'] as Record<string, unknown>[] | undefined)
        ?? [];
      const cols = (el.props['columns'] as string[] | undefined) ?? [];
      const rowsHtml = rows
        .map(
          (row) =>
            `<tr>${cols.map((c) => `<td style="border:1px solid #ccc;padding:4px">${row[c] ?? ''}</td>`).join('')}</tr>`,
        )
        .join('');
      return `<div style="${css}"><table style="border-collapse:collapse;width:100%">${rowsHtml}</table></div>`;
    }
    default:
      return '';
  }
}

function canvasToHtml(canvas: CanvasState, data: Record<string, unknown[]>): string {
  const page = canvas.pages[0];
  if (!page) return '<html><body></body></html>';

  const [pw, ph] = PAGE_SIZES[page.size] ?? PAGE_SIZES['A4']!;
  const { top = 40, right = 40, bottom = 40, left = 40 } = page.margins;
  const font = canvas.theme?.fontFamily ?? 'Arial, sans-serif';
  const bodyBg = canvas.theme?.primaryColor ? '' : '';

  const elementsHtml = page.elements.map((el) => elementToHtml(el, data)).join('\n');

  return `<!DOCTYPE html>
<html>
<head>
<meta charset="utf-8"/>
<style>
  * { box-sizing: border-box; margin: 0; padding: 0; }
  body { font-family: ${font}; width: ${pw}px; min-height: ${ph}px; }
  .page { position: relative; width: ${pw - left - right}px; min-height: ${ph - top - bottom}px; margin: ${top}px ${right}px ${bottom}px ${left}px; }
  ${bodyBg}
</style>
</head>
<body>
<div class="page">
${elementsHtml}
</div>
</body>
</html>`;
}

export const reportGenerateWorker = new Worker<ReportJobData>(
  'report-generate',
  async (job) => {
    const { generatedReportId, templateId, resolvedData, output, userId } = job.data;
    const channel = `user:${userId}`;

    try {
      await prisma.generatedReport.update({
        where: { id: generatedReportId },
        data: { status: 'processing' },
      });
      await job.updateProgress(5);
      logger.info({ jobId: job.id, templateId }, 'report-generate: started');

      const template = await prisma.reportTemplate.findUniqueOrThrow({
        where: { id: templateId },
        include: {
          versions: { orderBy: { createdAt: 'desc' }, take: 1 },
        },
      });
      // Prefer the template's live canvasJson (the designer's last saved state) —
      // same source the web /api/reports/generate route uses. Fall back to the
      // latest version snapshot only if canvasJson is absent.
      const canvasSource = (template.canvasJson as unknown) ?? template.versions[0]?.canvasJson;
      if (!canvasSource) throw new Error(`Template ${templateId} has no canvas`);

      const canvas = canvasSource as unknown as CanvasState;
      await job.updateProgress(15);

      let fileBuffer: Buffer;
      let contentType: string;
      let extension: string;

      if (output === 'docx') {
        throw new Error('DOCX generation in worker not yet implemented — use frontend engine');
      }

      // Generate PDF with Puppeteer
      const html = canvasToHtml(canvas, resolvedData);
      await job.updateProgress(25);

      const browser = await puppeteer.launch({
        headless: true,
        args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-gpu'],
        executablePath: env.CHROMIUM_PATH,
        timeout: env.REPORT_JOB_TIMEOUT_MS,
      });

      try {
        const page = await browser.newPage();
        await page.setContent(html, { waitUntil: 'load' });
        await job.updateProgress(60);

        const pdfBuffer = await page.pdf({ format: 'A4', printBackground: true });
        fileBuffer = Buffer.from(pdfBuffer);
        contentType = 'application/pdf';
        extension = 'pdf';
      } finally {
        await browser.close();
      }

      await job.updateProgress(75);

      // When the template requires a signature the authoritative hash is the one
      // the signer computes over the *signed* PDF (returned in x-signature-hash);
      // we persist that exact value so it matches the SignatureAuditLog row and
      // the verifier can resolve it. For unsigned reports we hash the PDF here.
      let signedAt: Date | null = null;
      let signerUserId: string | null = null;
      let hash: string;

      if (template.requiresSignature) {
        const appUrl = env.NEXT_PUBLIC_APP_URL || 'http://localhost:3650';
        const signUrl = `${appUrl}/api/reports/internal/sign`;
        logger.info({ jobId: job.id, signUrl }, 'Requesting digital signature from web internal API');

        const res = await fetch(signUrl, {
          method: 'POST',
          body: new Uint8Array(fileBuffer),
          headers: {
            'x-internal-secret': env.INTERNAL_API_SECRET || '',
            'x-user-id': userId,
            'x-generated-report-id': generatedReportId,
            'x-reason': template.signatureReason || 'Report certification',
            'Content-Type': 'application/pdf',
          },
        });

        if (!res.ok) {
          const errText = await res.text();
          throw new Error(`Failed to sign PDF (status ${res.status}): ${errText}`);
        }

        const signedArrayBuffer = await res.arrayBuffer();
        fileBuffer = Buffer.from(signedArrayBuffer);

        // Use the signer's hash (over the signed bytes) rather than recomputing,
        // so GeneratedReport.hash === SignatureAuditLog.documentHash.
        const signatureHash = res.headers.get('x-signature-hash');
        hash = signatureHash ?? crypto.createHash('sha256').update(fileBuffer).digest('hex');
        signedAt = new Date();
        signerUserId = userId;
      } else {
        hash = crypto.createHash('sha256').update(fileBuffer).digest('hex');
      }

      const s3Key = `reports/${generatedReportId}.${extension}`;
      await putFile(s3Key, fileBuffer, contentType);
      await job.updateProgress(90);

      await prisma.generatedReport.update({
        where: { id: generatedReportId },
        data: {
          status: 'done',
          filePath: s3Key,
          fileSize: fileBuffer.length,
          hash,
          signedAt,
          signerUserId,
        },
      });

      await job.updateProgress(100);
      logger.info({ jobId: job.id, generatedReportId, hash }, 'report-generate: done');

      hub.emit(channel, 'job:done', {
        jobId: job.id,
        type: 'report-generate',
        result: { generatedReportId, hash },
      });
    } catch (err) {
      logger.error({ err, jobId: job.id, generatedReportId }, 'report-generate: failed');

      await prisma.generatedReport.update({
        where: { id: generatedReportId },
        data: {
          status: 'failed',
          errorMessage: err instanceof Error ? err.message : 'Unknown error',
        },
      }).catch(() => undefined);

      hub.emit(channel, 'job:error', {
        jobId: job.id,
        type: 'report-generate',
        error: err instanceof Error ? err.message : 'Unknown error',
      });
      throw err;
    }
  },
  { connection: redis, concurrency: 2 },
);

reportGenerateWorker.on('failed', (job, err) => {
  logger.error({ err, jobId: job?.id }, 'report-generate worker: job failed');
});
