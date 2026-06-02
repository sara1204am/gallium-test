import crypto from 'node:crypto';
import forge from 'node-forge';
import { prisma } from '@/server/prisma';
import { isCertificateRevoked } from './revocation';

export interface VerificationResult {
  valid: boolean;
  reason?: string;
  /** Per-template verify UX (§8.5): 'preview' allows showing the document, 'confirm' only confirms. */
  verifyMode?: string;
  signerInfo?: {
    commonName: string;
    serialNumber: string;
    validFrom: Date;
    validTo: Date;
  };
}

export async function verifyDocumentByHash(hash: string): Promise<VerificationResult> {
  const report = await prisma.generatedReport.findUnique({
    where: { hash },
    select: {
      id: true,
      hash: true,
      signedAt: true,
      signerUserId: true,
      status: true,
      template: { select: { verifyMode: true } },
    },
  });

  if (!report) return { valid: false, reason: 'Document hash not found' };
  if (report.status !== 'done') return { valid: false, reason: 'Document generation not completed' };
  if (!report.signedAt) return { valid: false, reason: 'Document is not digitally signed' };

  const auditEntry = await prisma.signatureAuditLog.findFirst({
    where: { generatedReportId: report.id },
    orderBy: { signedAt: 'desc' },
  });
  if (!auditEntry) return { valid: false, reason: 'Signature audit entry not found' };

  const revoked = await isCertificateRevoked(auditEntry.certificateSerial);
  if (revoked) return { valid: false, reason: 'Signing certificate has been revoked' };

  const userCert = await prisma.userCertificate.findFirst({
    where: { serialNumber: auditEntry.certificateSerial },
  });
  if (!userCert) return { valid: false, reason: 'Signing certificate not found in database' };

  const certObj = forge.pki.certificateFromPem(userCert.certificate);

  return {
    valid: true,
    verifyMode: report.template?.verifyMode ?? 'preview',
    signerInfo: {
      commonName: certObj.subject.getField('CN')?.value as string ?? 'Unknown',
      serialNumber: userCert.serialNumber,
      validFrom: userCert.validFrom,
      validTo: userCert.validTo,
    },
  };
}

export async function verifyCertificateChain(userCertPem: string): Promise<boolean> {
  const caCerts = await prisma.pkiCertificate.findMany({
    where: { status: 'ACTIVE' },
    select: { certificate: true, type: true },
    orderBy: { type: 'asc' },
  });

  const caStore = forge.pki.createCaStore();
  for (const ca of caCerts) {
    caStore.addCertificate(forge.pki.certificateFromPem(ca.certificate));
  }

  try {
    const userCert = forge.pki.certificateFromPem(userCertPem);
    forge.pki.verifyCertificateChain(caStore, [userCert]);
    return true;
  } catch {
    return false;
  }
}

export function hashBuffer(buffer: Buffer): string {
  return crypto.createHash('sha256').update(buffer).digest('hex');
}
