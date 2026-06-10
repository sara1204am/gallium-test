import { prisma } from '@/server/prisma';
import { logger } from '@/server/logger';
import type { ReportRuntimeSettings } from '@ga10/shared/reports/settings';
import { getReportSettings, invalidateReportSettings } from './get-settings';

// Write side of the reports-module settings singleton. Resolves the single row
// (create-on-first-write so an unseeded DB still works), applies the validated
// patch, then invalidates the read cache so subsequent reads — including the hot
// signing/generation paths — see the change immediately.

export type ReportSettingsPatch = Partial<{
  pkiOrgName: string;
  pkiCountry: string;
  signerNameMode: 'locked' | 'open';
  defaultSignReason: string | null;
  cacheTtlSeconds: number;
  jobTimeoutMs: number;
  maxJobRetries: number;
  retentionDays: number;
}>;

/**
 * Rotate the active dev org-signing certificate so the next signature regenerates
 * one with the new identity. The cert subject (O=/CN) is baked in at generation,
 * so changing org name/country only takes effect on a fresh cert. We mark the
 * active cert `ROTATED` (not delete) so already-signed documents stay verifiable.
 * No-op in production (signing uses the env P12, not a DB org-signing cert).
 */
async function rotateOrgSigningCert(): Promise<void> {
  const { count } = await prisma.pkiCertificate.updateMany({
    where: { type: 'org-signing', status: 'ACTIVE' },
    data: { status: 'ROTATED' },
  });
  if (count > 0) {
    logger.info({ count }, 'report-settings: PKI identity changed — rotated org-signing cert(s)');
  }
}

export async function updateReportSettings(
  patch: ReportSettingsPatch,
  userId: string,
): Promise<ReportRuntimeSettings> {
  const existing = await prisma.reportSettings.findFirst({
    orderBy: { createdAt: 'asc' },
    select: { id: true, pkiOrgName: true, pkiCountry: true },
  });

  // A change to the cert-subject fields (org name / country) requires re-issuing
  // the signing cert. Only compare when a row already exists — the first write is
  // a fresh create, and any cert generated afterwards already uses these values.
  const identityChanged =
    !!existing &&
    ((patch.pkiOrgName !== undefined && patch.pkiOrgName !== existing.pkiOrgName) ||
      (patch.pkiCountry !== undefined && patch.pkiCountry !== existing.pkiCountry));

  if (existing) {
    await prisma.reportSettings.update({
      where: { id: existing.id },
      data: { ...patch, updatedBy: userId },
    });
  } else {
    await prisma.reportSettings.create({ data: { ...patch, updatedBy: userId } });
  }

  if (identityChanged) await rotateOrgSigningCert();

  invalidateReportSettings();
  return getReportSettings();
}
