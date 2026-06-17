import { prisma } from '@/server/prisma';
import { createRootCa } from '@/server/reports/pki/root-ca';
import { createIntermediateCa } from '@/server/reports/pki/intermediate-ca';

// Service layer for PKI CA bootstrap. Keeps the certificate-existence Prisma
// access and the CA-creation orchestration out of the route handler.

/**
 * Initialize the CA hierarchy in-process (C-5) — Root CA then Intermediate CA.
 * Idempotent: skips whichever already exists so re-running is safe. Returns which
 * tiers were freshly created.
 */
export async function initCaHierarchy(): Promise<{ createdRoot: boolean; createdIntermediate: boolean }> {
  const [rootExists, intExists] = await Promise.all([
    prisma.pkiCertificate.findFirst({ where: { type: 'root-ca' }, select: { id: true } }),
    prisma.pkiCertificate.findFirst({ where: { type: 'intermediate-ca' }, select: { id: true } }),
  ]);

  if (!rootExists) await createRootCa();
  if (!intExists) await createIntermediateCa();

  return { createdRoot: !rootExists, createdIntermediate: !intExists };
}
