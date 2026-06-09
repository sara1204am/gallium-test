import { createHash } from 'node:crypto';
import { Prisma } from '@prisma/client';
import { prisma } from '@/server/prisma';
import { storage } from '@/server/storage/storage';
import { redis } from '@/server/redis';
import { env } from '@/server/env';
import { docusealWebhookSchema, mapEventToStatus, type DocusealWebhookPayload } from './types';

const PRESIGN_TTL_SEC = 300;
const TERMINAL = new Set(['signed', 'declined', 'expired', 'failed']);

export interface SignatureStatusDto {
  status: string;
  signUrl: string;
  signedDownloadUrl?: string;
  auditDownloadUrl?: string;
}

type SignatureRow = NonNullable<Awaited<ReturnType<typeof prisma.reportSignature.findUnique>>>;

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

// Downloads the signed PDF (+ audit log) and persists everything, flipping the
// row to `signed`. Shared by the webhook handler and the pull-based reconcile so
// both paths store the document identically. Idempotency is the caller's job
// (both guard on the TERMINAL set before calling).
async function persistSigned(
  sig: SignatureRow,
  signedUrl: string,
  auditUrl: string | null,
  log: unknown,
): Promise<void> {
  const signedPdf = await downloadPdf(signedUrl);
  const signedKey = `reports/${sig.generatedReportId}.signed.pdf`;
  await storage.put(signedKey, signedPdf, 'application/pdf');

  let auditKey: string | null = null;
  if (auditUrl) {
    const auditPdf = await downloadPdf(auditUrl);
    auditKey = `reports/${sig.generatedReportId}.audit.pdf`;
    await storage.put(auditKey, auditPdf, 'application/pdf');
  }

  await prisma.reportSignature.update({
    where: { generatedReportId: sig.generatedReportId },
    data: {
      status: 'signed',
      signedFilePath: signedKey,
      auditLogPath: auditKey,
      signedHash: createHash('sha256').update(signedPdf).digest('hex'),
      submissionLog: log as Prisma.InputJsonValue,
      completedAt: new Date(),
    },
  });

  await publish(sig.createdBy, sig.generatedReportId, 'signed');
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
    await persistSigned(sig, signedUrl, parsed.data.audit_log_url ?? null, parsed);
  } else {
    await prisma.reportSignature.update({
      where: { submissionId },
      data: {
        status,
        submissionLog: parsed as unknown as Prisma.InputJsonValue,
        completedAt: new Date(),
      },
    });
    await publish(sig.createdBy, sig.generatedReportId, status);
  }
}

// ─── Pull-based reconcile (webhook-independent) ─────────────────────────────────
// Webhooks require DocuSeal to reach this app over a public URL. For local dev
// (and as resilience against missed webhooks) we also pull: query the DocuSeal
// API for the submission's current state and persist the signed document when it
// has completed. Triggered lazily by getSignatureStatus while a row is pending.

interface DocusealSubmissionApi {
  status?: string;
  audit_log_url?: string | null;
  combined_document_url?: string | null;
  documents?: Array<{ name?: string; url?: string }>;
}

function mapSubmissionStatus(status: string | undefined): string | null {
  switch (status) {
    case 'completed': return 'signed';
    case 'declined': return 'declined';
    case 'expired': return 'expired';
    default: return null; // still pending / opened / awaiting
  }
}

async function fetchSubmission(submissionId: string): Promise<DocusealSubmissionApi | null> {
  const key = env.DOCUSEAL_API_KEY;
  if (!key) return null;
  const baseUrl = env.DOCUSEAL_URL.replace(/\/$/, '');
  try {
    const res = await fetch(`${baseUrl}/submissions/${submissionId}`, {
      headers: { 'X-Auth-Token': key, Accept: 'application/json' },
    });
    if (!res.ok) return null;
    return (await res.json()) as DocusealSubmissionApi;
  } catch {
    return null;
  }
}

// Best-effort: pulls the submission from DocuSeal and persists a terminal state
// when reached. Never throws — a pull failure just leaves the row pending for the
// next poll (or the webhook) to resolve.
export async function reconcileSignature(generatedReportId: string): Promise<void> {
  const sig = await prisma.reportSignature.findUnique({ where: { generatedReportId } });
  if (!sig || TERMINAL.has(sig.status) || !sig.submissionId) return;

  const sub = await fetchSubmission(sig.submissionId);
  if (!sub) return;

  const mapped = mapSubmissionStatus(sub.status);
  if (!mapped) return; // still pending

  try {
    if (mapped === 'signed') {
      const signedUrl = sub.documents?.[0]?.url ?? sub.combined_document_url ?? undefined;
      if (!signedUrl) return; // completed but document not ready yet — retry next poll
      await persistSigned(sig, signedUrl, sub.audit_log_url ?? null, sub);
    } else {
      await prisma.reportSignature.update({
        where: { generatedReportId },
        data: { status: mapped, submissionLog: sub as unknown as Prisma.InputJsonValue, completedAt: new Date() },
      });
      await publish(sig.createdBy, generatedReportId, mapped);
    }
  } catch {
    // leave pending — webhook or the next poll will retry
  }
}

// Returns the signature status (+ presigned download URLs when available) for a
// report, or null if no signature was ever created. Used by the modal's initial
// load and its polling fallback. While the row is pending it first pulls the
// latest state from DocuSeal so the signed document surfaces even without a webhook.
export async function getSignatureStatus(
  generatedReportId: string,
): Promise<SignatureStatusDto | null> {
  let sig = await prisma.reportSignature.findUnique({ where: { generatedReportId } });
  if (!sig) return null;

  if (sig.status === 'pending') {
    await reconcileSignature(generatedReportId);
    sig = (await prisma.reportSignature.findUnique({ where: { generatedReportId } })) ?? sig;
  }

  const dto: SignatureStatusDto = { status: sig.status, signUrl: sig.signUrl ?? '' };
  if (sig.signedFilePath) dto.signedDownloadUrl = await storage.presign(sig.signedFilePath, 'get', PRESIGN_TTL_SEC);
  if (sig.auditLogPath) dto.auditDownloadUrl = await storage.presign(sig.auditLogPath, 'get', PRESIGN_TTL_SEC);
  return dto;
}
