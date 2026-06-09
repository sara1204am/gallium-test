import { Worker } from 'bullmq';
import crypto from 'node:crypto';
import puppeteer from 'puppeteer';
import { renderCanvasHtml, findDocusealSignaturePlacement, toDocusealArea, canvasPageSizePx } from '@ga10/shared';
import type { CanvasState } from '@ga10/shared';
import { redis } from '../redis';
import { logger } from '../logger';
import { hub } from '../ws/hub';
import { prisma } from '../prisma';
import { putFile } from '../storage';
import { env } from '../env';
import { renderCanvasDocx } from './report-docx-renderer';
import { createSignatureForReport } from './docuseal/submit';

// Mirrors ReportJobData from apps/web/src/server/queues/report-generate.queue.ts.
// Kept local so the worker has no cross-app import path dependency.
interface ReportJobData {
  generatedReportId: string;
  templateId: string;
  resolvedData: Record<string, unknown[]>;
  output: 'pdf' | 'docx' | 'preview';
  engine: 'auto' | 'frontend' | 'backend';
  userId: string;
  // Render-ready canvas from the web route (formulas + system tokens already
  // resolved, P1-5). Preferred over the DB canvas when present.
  canvas?: CanvasState;
  // Render inputs resolved by the web route from the published snapshot (or the
  // owner's draft). When absent (subscription deliveries) the worker falls back
  // to the published snapshot, then the live template, so the signing flags match
  // the canvas actually rendered — not a since-edited draft.
  requiresSignature?: boolean;
  requiresDocusealSignature?: boolean;
  signatureReason?: string | null;
}

export const reportGenerateWorker = new Worker<ReportJobData>(
  'report-generate',
  async (job) => {
    const { generatedReportId, templateId, resolvedData, output, userId, canvas: prerenderedCanvas } = job.data;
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
      // The published snapshot served to end users (null until first publish).
      const publishedVersion = template.publishedVersionId
        ? await prisma.reportTemplateVersion.findUnique({ where: { id: template.publishedVersionId } })
        : null;
      // Canvas precedence: the render-ready canvas the web route sent (formulas +
      // system tokens already resolved, P1-5) → the PUBLISHED snapshot (end-user
      // deliveries like subscriptions, which pass no canvas) → the live draft.
      const canvasSource =
        prerenderedCanvas
        ?? (publishedVersion?.canvasJson as unknown)
        ?? (template.canvasJson as unknown)
        ?? template.versions[0]?.canvasJson;
      if (!canvasSource) throw new Error(`Template ${templateId} has no canvas`);

      const canvas = canvasSource as unknown as CanvasState;

      // Signing flags must match the canvas rendered: prefer what the web route
      // resolved (matches its canvas), else the published snapshot, else the draft.
      const eff = {
        requiresSignature: job.data.requiresSignature ?? publishedVersion?.requiresSignature ?? template.requiresSignature,
        requiresDocusealSignature: job.data.requiresDocusealSignature ?? publishedVersion?.requiresDocusealSignature ?? template.requiresDocusealSignature,
        signatureReason: job.data.signatureReason ?? publishedVersion?.signatureReason ?? template.signatureReason,
      };
      await job.updateProgress(15);

      // Locate the placed DocuSeal signature field (if any) up front: it drives
      // both the PDF page sizing (WYSIWYG so the overlay lands correctly) and the
      // DocuSeal field area sent at submission.
      const docusealPlacement = eff.requiresDocusealSignature
        ? findDocusealSignaturePlacement(canvas)
        : null;

      let fileBuffer: Buffer;
      let contentType: string;
      let extension: string;

      if (output === 'docx') {
        // DOCX path — all pages rendered via the worker-local docx renderer.
        // (Digital signing below is PDF-only, so DOCX output is never signed.)
        fileBuffer = await renderCanvasDocx(canvas, resolvedData);
        contentType =
          'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
        extension = 'docx';
        await job.updateProgress(60);
      } else {
        // PDF path — the shared backend HTML renderer covers ALL pages + all 10
        // element types; Puppeteer paginates the page-break-separated blocks.
        const html = renderCanvasHtml(canvas, resolvedData);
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

          // Size the PDF page to the canvas page in PX so the rendered HTML
          // (laid out at PAGE_SIZES_PT px) fills the sheet exactly. `format:'A4'`
          // maps to 794×1123 CSS px (96 dpi), which shrinks the 595×842px content
          // into the top-left corner with white margins on every side (and the
          // DocuSeal field fraction maps 1:1 onto the PDF as a bonus).
          const sizingPage =
            docusealPlacement?.page ??
            canvas.pages.find((p) => p.id === canvas.selectedPageId) ??
            canvas.pages[0];
          const pageBox = sizingPage ? canvasPageSizePx(sizingPage) : { width: 595.28, height: 841.89 };
          const pdfBuffer = await page.pdf({
            width: `${pageBox.width}px`,
            height: `${pageBox.height}px`,
            printBackground: true,
          });
          fileBuffer = Buffer.from(pdfBuffer);
          contentType = 'application/pdf';
          extension = 'pdf';
        } finally {
          await browser.close();
        }
      }

      await job.updateProgress(75);

      // When the template requires a signature the authoritative hash is the one
      // the signer computes over the *signed* PDF (returned in x-signature-hash);
      // we persist that exact value so it matches the SignatureAuditLog row and
      // the verifier can resolve it. For unsigned reports we hash the PDF here.
      let signedAt: Date | null = null;
      let signerUserId: string | null = null;
      let hash: string;

      // Digital signing is PDF-only (the internal signer embeds a PAdES signature
      // into the PDF). DOCX output is therefore never signed.
      if (eff.requiresSignature && extension === 'pdf') {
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
            'x-reason': eff.signatureReason || 'Report certification',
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

      // External DocuSeal signature (PDF only). Runs BEFORE we mark the report
      // `done` so the ReportSignature row (pending/failed) already exists when the
      // web sees status='done' and queries the signature — otherwise the client's
      // status check races ahead of the row and reports "no signature".
      // Self-contained + non-throwing: a DocuSeal failure marks the signature
      // `failed` but never blocks the already-rendered report from completing.
      if (eff.requiresDocusealSignature && extension === 'pdf') {
        await createSignatureForReport({
          generatedReportId,
          templateId,
          userId,
          pdfBuffer: fileBuffer,
          reportName: template.name,
          // Field placement → DocuSeal area. Absent for legacy flag-only templates
          // with no placed field (submission then has no signature widget).
          signatureField: docusealPlacement
            ? {
                area: toDocusealArea(docusealPlacement),
                role: String(docusealPlacement.element.props?.['signerRole'] ?? ''),
                required: docusealPlacement.element.props?.['required'] !== false,
              }
            : undefined,
        });
      }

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
