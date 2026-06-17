import { getTranslations } from 'next-intl/server';
import { prisma } from '@/server/prisma';
import { PkiPanelClient } from './PkiPanelClient';

export default async function PkiPage() {
  const t = await getTranslations('reports.admin.pki');

  const [pkiCerts, userCerts, revokedCerts, auditLogs] = await Promise.all([
    prisma.pkiCertificate.findMany({ orderBy: { validTo: 'asc' } }),
    prisma.userCertificate.findMany({
      where: { status: 'ACTIVE' },
      orderBy: { validTo: 'asc' },
      take: 50,
    }),
    prisma.revokedCertificate.findMany({ orderBy: { revokedAt: 'desc' }, take: 50 }),
    prisma.signatureAuditLog.findMany({ orderBy: { signedAt: 'desc' }, take: 50 }),
  ]);

  // Derive init status from the DB, not an env flag (C-5). The stored type is
  // 'root-ca' / 'intermediate-ca' (lowercase-hyphen) — the previous 'ROOT_CA'
  // comparison never matched, so the panel always showed "not initialized".
  const rootCa = pkiCerts.find((c) => c.type === 'root-ca');
  const intermediateCa = pkiCerts.find((c) => c.type === 'intermediate-ca');
  const pkiInitialized = rootCa?.status === 'ACTIVE' && intermediateCa?.status === 'ACTIVE';

  return (
    <div className="p-6 space-y-6">
      <h1 className="text-2xl font-semibold">{t('title')}</h1>
      <PkiPanelClient
        pkiInitialized={pkiInitialized}
        rootCaStatus={rootCa?.status ?? null}
        userCerts={userCerts.map((c) => ({
          id: c.id,
          userId: c.userId,
          serialNumber: c.serialNumber,
          validTo: c.validTo.toISOString(),
          status: c.status,
        }))}
        revokedCerts={revokedCerts.map((c) => ({
          id: c.id,
          serialNumber: c.serialNumber,
          revokedAt: c.revokedAt.toISOString(),
          reason: c.reason,
        }))}
        auditLogs={auditLogs.map((l) => ({
          id: l.id,
          userId: l.userId,
          generatedReportId: l.generatedReportId,
          documentHash: l.documentHash,
          certificateSerial: l.certificateSerial,
          signedAt: l.signedAt.toISOString(),
          reason: l.reason,
        }))}
      />
    </div>
  );
}
