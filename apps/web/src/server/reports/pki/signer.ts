import { prisma } from '@/server/prisma';
import { signPdf } from '@ga10/shared/reports/pki/signer';
import { resolveSigningCert } from './org-cert';

// The PKCS#7/PAdES signer lives in @ga10/shared (shared with the worker). This
// wrapper resolves the org cert via the web Prisma adapter, signs, and records
// the audit row — preserving the stable `signPdfReport` API its callers use.

export interface SignOptions {
  userId: string;
  generatedReportId: string;
  reason?: string;
}

export interface SignResult {
  signedPdf: Buffer;
  hash: string;
}

export async function signPdfReport(
  pdfBuffer: Buffer,
  options: SignOptions,
): Promise<SignResult> {
  const { userId, generatedReportId, reason = 'Report certification' } = options;

  const cert = await resolveSigningCert();
  const { signedPdf, hash, certificateSerial } = await signPdf(pdfBuffer, cert, { userId, reason });

  await prisma.signatureAuditLog.create({
    data: {
      userId,
      generatedReportId,
      documentHash: hash,
      certificateSerial,
      reason,
    },
  });

  return { signedPdf, hash };
}
