import { Worker, Queue } from 'bullmq';
import puppeteer from 'puppeteer';
import { PutObjectCommand, S3Client } from '@aws-sdk/client-s3';
import { redis } from '../redis';
import { prisma } from '../prisma';
import { hub } from '../ws/hub';
import { logger } from '../logger';
import { env } from '../env';

// Fire-and-forget summary queue — imported lazily to avoid circular dep
const reportSummaryQueue = new Queue('report-summary', { connection: redis });

const s3 = new S3Client({
  endpoint: env.MINIO_ENDPOINT,
  region: env.MINIO_REGION,
  forcePathStyle: true,
  credentials: { accessKeyId: env.MINIO_ACCESS_KEY, secretAccessKey: env.MINIO_SECRET_KEY },
});

export interface ReportPdfJobData {
  executionId: string;
  userId: string;
  html: string;
}

export const reportPdfWorker = new Worker<ReportPdfJobData>(
  'report-pdf',
  async (job) => {
    const { executionId, userId, html } = job.data;

    await job.updateProgress(10);

    let browser: Awaited<ReturnType<typeof puppeteer.launch>> | undefined;
    try {
      browser = await puppeteer.launch({
        headless: true,
        executablePath: process.env.CHROMIUM_PATH ?? undefined,
        args: ['--no-sandbox', '--disable-setuid-sandbox', '--disable-gpu'],
      });

      const page = await browser.newPage();
      await page.setContent(html, { waitUntil: 'load', timeout: 30_000 });

      await job.updateProgress(50);

      const pdfBuffer = await page.pdf({
        format: 'A4',
        printBackground: true,
        margin: { top: '16mm', bottom: '16mm', left: '12mm', right: '12mm' },
      });

      await browser.close();
      browser = undefined;

      await job.updateProgress(70);

      const storageKey = `reports/pdf/${executionId}.pdf`;
      await s3.send(
        new PutObjectCommand({
          Bucket: env.MINIO_BUCKET,
          Key: storageKey,
          Body: pdfBuffer,
          ContentType: 'application/pdf',
        }),
      );

      await job.updateProgress(90);

      await prisma.report_execution.update({
        where: { id: executionId },
        data: { storageKey, pdfStatus: 'DONE' },
      });

      await job.updateProgress(100);

      hub.emit(`user:${userId}`, 'job:done', {
        jobId: job.id,
        queue: 'report-pdf',
        result: { executionId, storageKey },
      });

      // Enqueue AI summary — fire-and-forget, never block the PDF response
      if (env.QUEUE_REPORT_SUMMARY_ENABLED) {
        reportSummaryQueue.add('summarise', {
          executionId,
          userId,
          htmlSample: html.slice(0, 40_000),
        }).catch((err: unknown) => logger.warn({ err, executionId }, 'report-pdf: failed to enqueue summary'));
      }

      logger.info({ jobId: job.id, executionId, storageKey }, 'report-pdf: done');
    } catch (err) {
      await browser?.close().catch(() => undefined);
      await prisma.report_execution.update({
        where: { id: executionId },
        data: { pdfStatus: 'FAILED' },
      });
      hub.emit(`user:${userId}`, 'job:failed', {
        jobId: job.id,
        queue: 'report-pdf',
        error: err instanceof Error ? err.message : String(err),
      });
      throw err;
    }
  },
  { connection: redis, concurrency: 1 },
);

reportPdfWorker.on('failed', (job, err) => {
  logger.error({ err, jobId: job?.id }, 'report-pdf job failed');
});
