import { prisma } from '@/server/prisma';
import { storage, streamToBuffer } from '@/server/storage/storage';
import { signPdfReport } from '../pki/signer';
import { getReportSettings } from '../settings/get-settings';
import { embedSignatureImage, type SignatureArea } from './embed';

/** Authoritative display name for the logged-in user (mirrors the client's
 * session-name derivation), used when signerNameMode is 'locked'. */
async function resolveUserName(userId: string): Promise<string | null> {
  const u = await prisma.user.findUnique({
    where: { id: userId },
    select: { firstName: true, lastName: true, username: true, email: true },
  });
  if (!u) return null;
  return [u.firstName, u.lastName].filter(Boolean).join(' ').trim() || u.username || u.email || null;
}

export interface SignReportInput {
  generatedReportId: string;
  userId: string;
  imageDataUrl: string;
  area: SignatureArea;
  signerName: string;
  /** Signer role / "cargo" — optional, entered in the sign modal. */
  signerRole?: string;
  reason?: string;
}

export interface SignReportResult {
  hash: string;
  downloadUrl: string;
}

/**
 * Native signing orchestrator: read the unsigned PDF → embed the visual
 * signature → apply the detached PKCS#7 signature with the org cert → store the
 * signed PDF back under the same key → update audit/status rows.
 */
export async function signReport(input: SignReportInput): Promise<SignReportResult> {
  const { generatedReportId, userId, imageDataUrl, area } = input;

  const report = await prisma.generatedReport.findFirst({
    where: { id: generatedReportId },
    select: { id: true, filePath: true, requestedBy: true, templateId: true },
  });
  if (!report || !report.filePath) throw new Error('report_not_found');
  if (report.requestedBy !== userId) throw new Error('forbidden');

  // Signer-name policy: in 'locked' mode the name is the authenticated user's
  // (server-authoritative — a client-supplied name is ignored); in 'open' mode
  // the client may set a custom display name.
  const settings = await getReportSettings();
  const signerName =
    settings.signerNameMode === 'locked'
      ? (await resolveUserName(userId)) ?? input.signerName
      : input.signerName;

  const signerRole = input.signerRole?.trim() || null;

  const unsigned = await streamToBuffer(await storage.get(report.filePath));

  // Draw the signer name (+ optional role) as caption text under the signature
  // image, so both are visible in the generated PDF — not just in the PKI metadata.
  const withImage = await embedSignatureImage(unsigned, {
    imageDataUrl,
    area,
    signerName,
    signerRole,
  });

  const reason = input.reason ?? settings.defaultSignReason ?? `Firmado por ${signerName}`;
  const { signedPdf, hash } = await signPdfReport(withImage, {
    userId,
    generatedReportId,
    reason,
    signerName,
  });

  await storage.put(report.filePath, signedPdf, 'application/pdf');

  const now = new Date();

  await prisma.generatedReport.update({
    where: { id: generatedReportId },
    data: { hash, signedAt: now, signerUserId: userId },
  });

  await prisma.reportSignature.upsert({
    where: { generatedReportId },
    update: {
      provider: 'native',
      status: 'signed',
      signedFilePath: report.filePath,
      signedHash: hash,
      signerUserId: userId,
      signerName,
      signerRole,
      completedAt: now,
    },
    create: {
      generatedReportId,
      templateId: report.templateId,
      provider: 'native',
      status: 'signed',
      signedFilePath: report.filePath,
      signedHash: hash,
      signerUserId: userId,
      signerName,
      signerRole,
      createdBy: userId,
      completedAt: now,
    },
  });

  const downloadUrl = await storage.presign(report.filePath, 'get', 300);

  return { hash, downloadUrl };
}
