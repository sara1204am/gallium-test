import { prisma } from '../prisma';
import { resolveSigningCert, type PkiCertStore } from '@ga10/shared/reports/pki/cert';
import { signPdf } from '@ga10/shared/reports/pki/signer';
import { getReportSettings } from '../reports/settings';

// In-process PKI signing for the worker — replaces the old HTTP round-trip to the
// web app's /api/reports/internal/sign (which serialized the whole PDF twice over
// the network and coupled signing to the web app being up). Uses the same shared
// signer + cert resolver as the web app, wired to the worker's own Prisma client.

const store: PkiCertStore = {
  async findActiveCert() {
    const c = await prisma.pkiCertificate.findFirst({
      where: { type: 'org-signing', status: 'ACTIVE', validTo: { gt: new Date() } },
    });
    return c
      ? { encryptedPrivateKey: c.encryptedPrivateKey, serialNumber: c.serialNumber, commonName: c.commonName }
      : null;
  },
  async persistCert(row) {
    await prisma.pkiCertificate.create({
      data: {
        type: 'org-signing',
        commonName: row.commonName,
        certificate: '',
        encryptedPrivateKey: row.encryptedPrivateKey,
        serialNumber: row.serialNumber,
        validFrom: row.validFrom,
        validTo: row.validTo,
        status: 'ACTIVE',
      },
    });
  },
};

export interface SignReportInput {
  userId: string;
  generatedReportId: string;
  reason?: string;
}

/** Authoritative display name for a user (mirrors the web app's derivation). */
async function resolveUserName(userId: string): Promise<string | null> {
  const u = await prisma.user.findUnique({
    where: { id: userId },
    select: { firstName: true, lastName: true, username: true, email: true },
  });
  if (!u) return null;
  return [u.firstName, u.lastName].filter(Boolean).join(' ').trim() || u.username || u.email || null;
}

/** Sign a generated report PDF in-process and record the signature audit row. */
export async function signGeneratedReportPdf(
  pdfBuffer: Buffer,
  { userId, generatedReportId, reason }: SignReportInput,
): Promise<{ signedPdf: Buffer; hash: string }> {
  const settings = await getReportSettings();
  const resolvedReason = reason ?? settings.defaultSignReason ?? 'Report certification';
  const signerName = (await resolveUserName(userId)) ?? undefined;
  const cert = await resolveSigningCert(store, {
    orgName: settings.pkiOrgName,
    country: settings.pkiCountry,
  });
  const { signedPdf, hash, certificateSerial } = await signPdf(pdfBuffer, cert, {
    userId,
    reason: resolvedReason,
    country: settings.pkiCountry,
    signerName,
  });

  await prisma.signatureAuditLog.create({
    data: { userId, generatedReportId, documentHash: hash, certificateSerial, reason: resolvedReason },
  });

  return { signedPdf, hash };
}
