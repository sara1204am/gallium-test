import type { Job } from 'bullmq';
import type { Readable } from 'node:stream';
import { getFile, putFile } from '../storage';
import { prisma } from '../prisma';
import { hub } from '../ws/hub';
import { logger } from '../logger';
import { scanner } from '../scan';
import { convertDocxToPdf } from './libreoffice';

export interface DocxImportJobData {
  importId: string;
  sourceKey: string;
  userId: string;
}

async function streamToBuffer(stream: Readable): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of stream) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array));
  }
  return Buffer.concat(chunks);
}

/** DOCX→PDF conversion step. The AI/vision runs later in WEB (recognizePdfToSpec)
 *  on the produced PDF — the worker never calls the LLM (§19 stays in web). */
export async function processDocxImport(job: Job<DocxImportJobData>): Promise<void> {
  const { importId, sourceKey, userId } = job.data;
  const channel = `user:${userId}`;
  try {
    await job.updateProgress(10);
    const docx = await streamToBuffer(await getFile(sourceKey));

    // F5 hardening (security.md "File Uploads"): virus-scan the DOCX before it
    // reaches LibreOffice. An infected file is a terminal verdict — mark the
    // import failed and return WITHOUT throwing, so BullMQ does not retry a scan
    // that will always come back INFECTED.
    const scan = await scanner.scanBuffer(docx);
    if (scan.status === 'INFECTED') {
      logger.warn({ importId, signature: scan.signature }, 'docx-import: rejected — infected file');
      await prisma.reportDocumentImport.update({
        where: { id: importId },
        data: { status: 'failed', errorMessage: 'infected', updatedAt: Date.now() / 1000 },
      });
      hub.emit(channel, 'job:error', { jobId: job.id, type: 'report-docx-import', error: 'infected' });
      return;
    }

    const pdf = await convertDocxToPdf(docx);
    const pdfKey = `imports/${importId}/converted.pdf`;
    await putFile(pdfKey, pdf, 'application/pdf');
    await prisma.reportDocumentImport.update({
      where: { id: importId },
      data: { status: 'converted', pdfKey, updatedAt: Date.now() / 1000 },
    });
    await job.updateProgress(100);
    hub.emit(channel, 'job:done', { jobId: job.id, type: 'report-docx-import', result: { importId } });
  } catch (err) {
    logger.error({ err, importId }, 'docx-import conversion failed');
    await prisma.reportDocumentImport
      .update({ where: { id: importId }, data: { status: 'failed', errorMessage: err instanceof Error ? err.message : 'conversion_failed', updatedAt: Date.now() / 1000 } })
      .catch(() => undefined);
    hub.emit(channel, 'job:error', { jobId: job.id, type: 'report-docx-import', error: 'conversion_failed' });
    throw err; // let BullMQ record the failure / retry
  }
}
