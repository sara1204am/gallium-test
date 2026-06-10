import { prisma } from '@/server/prisma';
import { signPdf } from '@ga10/shared/reports/pki/signer';
import { resolveSigningCert } from './org-cert';
import { getReportSettings } from '../settings/get-settings';

// The PKCS#7/PAdES signer lives in @ga10/shared (shared with the worker). This
// wrapper resolves the org cert via the web Prisma adapter, signs, and records
// the audit row — preserving the stable `signPdfReport` API its callers use.

export interface SignOptions {
  userId: string;
  generatedReportId: string;
  reason?: string;
  /** Human signer name → signature `/Name` (visible in the viewer). */
  signerName?: string;
}

export interface SignResult {
  signedPdf: Buffer;
  hash: string;
}

export async function signPdfReport(
  pdfBuffer: Buffer,
  options: SignOptions,
): Promise<SignResult> {
  const { userId, generatedReportId } = options;

  const settings = await getReportSettings();
  const reason = options.reason ?? settings.defaultSignReason ?? 'Report certification';

  const cert = await resolveSigningCert();
  const { signedPdf, hash, certificateSerial } = await signPdf(pdfBuffer, cert, {
    userId,
    reason,
    country: settings.pkiCountry,
    signerName: options.signerName,
  });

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
