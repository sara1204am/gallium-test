// Portal certificates repository — pure functions over portal_certificate.
// Every query gates on beneficiaryId to prevent cross-tenant leakage.
import type { Prisma, PrismaClient } from '@prisma/client';

type Db = PrismaClient | Prisma.TransactionClient;

// ── Selects ────────────────────────────────────────────────────────────────

const CERT_SELECT = {
  id: true,
  name: true,
  type: true,
  issuedBy: true,
  dmsId: true,
  issuedAt: true,
  createdAt: true,
} as const;

export type PortalCertificate = Prisma.portal_certificateGetPayload<{
  select: typeof CERT_SELECT;
}>;

// ── Queries ────────────────────────────────────────────────────────────────

export async function listCertificates(
  db: Db,
  beneficiaryId: string,
  opts: { page?: number; limit?: number } = {},
): Promise<{ items: PortalCertificate[]; total: number }> {
  const page = Math.max(1, opts.page ?? 1);
  const limit = Math.min(100, opts.limit ?? 20);
  const skip = (page - 1) * limit;

  const where: Prisma.portal_certificateWhereInput = {
    beneficiaryId,
    softDelete: false,
  };

  const [items, total] = await Promise.all([
    (db as PrismaClient).portal_certificate.findMany({
      where,
      select: CERT_SELECT,
      orderBy: { issuedAt: 'desc' },
      skip,
      take: limit,
    }),
    (db as PrismaClient).portal_certificate.count({ where }),
  ]);

  return { items, total };
}

export async function getCertificate(
  db: Db,
  certId: string,
  beneficiaryId: string,
): Promise<PortalCertificate | null> {
  return (db as PrismaClient).portal_certificate.findFirst({
    where: { id: certId, beneficiaryId, softDelete: false },
    select: CERT_SELECT,
  });
}
