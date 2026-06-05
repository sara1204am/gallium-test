import { createHash } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { prisma } from '@/server/prisma';
import { storage } from '@/server/storage/storage';
import { redis } from '@/server/redis';
import { docusealWebhookSchema, mapEventToStatus, type DocusealWebhookPayload } from './types';

const PRESIGN_TTL_SEC = 300;
const TERMINAL = new Set(['signed', 'declined', 'expired', 'failed']);

export interface SignatureStatusDto {
  status: string;
  signUrl: string;
  signedDownloadUrl?: string;
  auditDownloadUrl?: string;
}

async function downloadPdf(url: string): Promise<Buffer> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`docuseal: download failed ${res.status} for ${url}`);
  const ct = res.headers.get('content-type') ?? '';
  if (!ct.includes('application/pdf') && !ct.includes('octet-stream')) {
    throw new Error(`docuseal: unexpected content-type "${ct}" for ${url}`);
  }
  return Buffer.from(await res.arrayBuffer());
}

async function publish(userId: string, generatedReportId: string, status: string): Promise<void> {
  try {
    await redis.publish(`report:signature:${userId}`, JSON.stringify({ generatedReportId, status }));
  } catch {
    // non-fatal: Redis publish failure must not block the webhook response
  }
}

// Processes a DocuSeal webhook. Idempotent by submissionId: a webhook for a
// row already in a terminal state is a no-op. Accepts the raw parsed JSON;
// validates with zod and ignores events / submissions we don't track.
export async function handleWebhook(payload: unknown): Promise<void> {
  const parsed: DocusealWebhookPayload = docusealWebhookSchema.parse(payload);
  const status = mapEventToStatus(parsed.event_type);
  if (!status) return;

  const submissionId = String(parsed.data.id);
  const sig = await prisma.reportSignature.findUnique({ where: { submissionId } });
  if (!sig) return;
  if (TERMINAL.has(sig.status)) return;

  if (status === 'signed') {
    const signedUrl = parsed.data.documents?.[0]?.url;
    if (!signedUrl) throw new Error('docuseal: completed event without a signed document url');
    const signedPdf = await downloadPdf(signedUrl);
    const signedKey = `reports/${sig.generatedReportId}.signed.pdf`;
    await storage.put(signedKey, signedPdf, 'application/pdf');

    let auditKey: string | null = null;
    if (parsed.data.audit_log_url) {
      const auditPdf = await downloadPdf(parsed.data.audit_log_url);
      auditKey = `reports/${sig.generatedReportId}.audit.pdf`;
      await storage.put(auditKey, auditPdf, 'application/pdf');
    }

    await prisma.reportSignature.update({
      where: { submissionId },
      data: {
        status: 'signed',
        signedFilePath: signedKey,
        auditLogPath: auditKey,
        signedHash: createHash('sha256').update(signedPdf).digest('hex'),
        submissionLog: parsed as unknown as Prisma.InputJsonValue,
        completedAt: new Date(),
      },
    });
  } else {
    await prisma.reportSignature.update({
      where: { submissionId },
      data: {
        status,
        submissionLog: parsed as unknown as Prisma.InputJsonValue,
        completedAt: new Date(),
      },
    });
  }

  await publish(sig.createdBy, sig.generatedReportId, status);
}

// Returns the signature status (+ presigned download URLs when available) for a
// report, or null if no signature was ever created. Used by the modal's initial
// load and its polling fallback.
export async function getSignatureStatus(
  generatedReportId: string,
): Promise<SignatureStatusDto | null> {
  const sig = await prisma.reportSignature.findUnique({ where: { generatedReportId } });
  if (!sig) return null;
  const dto: SignatureStatusDto = { status: sig.status, signUrl: sig.signUrl };
  if (sig.signedFilePath) dto.signedDownloadUrl = await storage.presign(sig.signedFilePath, 'get', PRESIGN_TTL_SEC);
  if (sig.auditLogPath) dto.auditDownloadUrl = await storage.presign(sig.auditLogPath, 'get', PRESIGN_TTL_SEC);
  return dto;
}
