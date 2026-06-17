import { Worker } from 'bullmq';
import crypto from 'node:crypto';
import { withPage } from '../chromium';
import { renderCanvasHtml, findSignatureField, canvasPageSizePx } from '@ga10/shared';
import type { CanvasState } from '@ga10/shared';
import { redis } from '../redis';
import { logger } from '../logger';
import { hub } from '../ws/hub';
import { prisma } from '../prisma';
import { putFile } from '../storage';
import { renderCanvasDocx } from './report-docx-renderer';
import { signGeneratedReportPdf } from './sign-report-pki';
import { getReportSettings } from '../reports/settings';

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
  signatureReason?: string | null;
  // Output-cache key (C-9) from the web generate route. When present we write the
  // result to the shared Redis cache on completion so an identical backend report
  // returns instantly within the TTL (mirrors the web frontend-path cache write).
  cacheKey?: string | null;
}

export const reportGenerateWorker = new Worker<ReportJobData>(
  'report-generate',
  async (job) => {
    const { generatedReportId, templateId, resolvedData, output, userId, canvas: prerenderedCanvas, cacheKey } = job.data;
    const channel = `user:${userId}`;

    try {
      const settings = await getReportSettings();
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
        signatureReason: job.data.signatureReason ?? publishedVersion?.signatureReason ?? template.signatureReason,
      };
      await job.updateProgress(15);

      // Locate the placed signature field (if any) up front: it drives the PDF
      // page sizing (WYSIWYG so the in-browser signing overlay lands correctly on
      // that page). The interactive signature itself is captured client-side after
      // generation (InlineSignPanel → /api/reports/signature/[id]/sign).
      const signatureFieldPlacement = findSignatureField(canvas);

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

        // Render on the shared (warm) Chromium — a fresh page per job, no
        // per-job browser launch (see ../chromium).
        fileBuffer = await withPage(async (page) => {
          await page.setContent(html, { waitUntil: 'load', timeout: settings.jobTimeoutMs });
          await job.updateProgress(60);

          // Size the PDF page to the canvas page in PX so the rendered HTML
          // (laid out at PAGE_SIZES_PT px) fills the sheet exactly. `format:'A4'`
          // maps to 794×1123 CSS px (96 dpi), which shrinks the 595×842px content
          // into the top-left corner with white margins on every side (and the
          // signature field fraction maps 1:1 onto the PDF as a bonus).
          const sizingPage =
            signatureFieldPlacement?.page ??
            canvas.pages.find((p) => p.id === canvas.selectedPageId) ??
            canvas.pages[0];
          const pageBox = sizingPage ? canvasPageSizePx(sizingPage) : { width: 595.28, height: 841.89 };
          const pdfBuffer = await page.pdf({
            width: `${pageBox.width}px`,
            height: `${pageBox.height}px`,
            printBackground: true,
            timeout: settings.jobTimeoutMs,
          });
          return Buffer.from(pdfBuffer);
        });
        contentType = 'application/pdf';
        extension = 'pdf';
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
        // Sign in-process (no HTTP hop to the web app) — same shared PKI signer.
        logger.info({ jobId: job.id, generatedReportId }, 'report-generate: signing PDF in-process');
        const signed = await signGeneratedReportPdf(fileBuffer, {
          userId,
          generatedReportId,
          reason: eff.signatureReason || 'Report certification',
        });
        // The signer's hash is over the signed bytes, so GeneratedReport.hash ===
        // SignatureAuditLog.documentHash.
        fileBuffer = signed.signedPdf;
        hash = signed.hash;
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

      // Output cache (C-9): mirror the web frontend-path cache write so an
      // identical backend report (signed / charts / large data) returns instantly
      // within the TTL instead of re-rendering. The web route computed and passed
      // the key; we store the same { generatedReportId, hash } shape it reads.
      // Best-effort — a Redis hiccup must never fail a successfully-rendered job.
      if (cacheKey && settings.cacheTtlSeconds > 0) {
        await redis
          .set(cacheKey, JSON.stringify({ generatedReportId, hash }), 'EX', settings.cacheTtlSeconds)
          .catch((err) => logger.warn({ err, cacheKey }, 'report-generate: cache write failed'));
      }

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
