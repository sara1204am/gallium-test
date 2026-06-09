// Portal certificates service — thin wrapper over portal-certificates.repository.
// Enforces cross-tenant guards and throws typed errors.
import { NotFoundError } from '@/server/http/errors';
import {
  listCertificates,
  getCertificate,
  type PortalCertificate,
} from '@/server/repositories/portal-certificates.repository';
import { prisma } from '@/server/prisma';

// ── List ───────────────────────────────────────────────────────────────────

export async function listBeneficiaryCertificates(
  beneficiaryId: string,
  opts: { page?: number; limit?: number } = {},
): Promise<{ items: PortalCertificate[]; total: number; page: number; limit: number }> {
  const page = Math.max(1, opts.page ?? 1);
  const limit = Math.min(50, opts.limit ?? 20);
  const { items, total } = await listCertificates(prisma, beneficiaryId, { page, limit });
  return { items, total, page, limit };
}

// ── Get single ─────────────────────────────────────────────────────────────

export async function getBeneficiaryCertificate(
  certId: string,
  beneficiaryId: string,
): Promise<PortalCertificate> {
  const cert = await getCertificate(prisma, certId, beneficiaryId);
  if (!cert) throw new NotFoundError('certificate_not_found');
  return cert;
}
