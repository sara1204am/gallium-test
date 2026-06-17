import { prisma } from '@/server/prisma';

export async function revokeUserCertificate(
  userId: string,
  serialNumber: string,
  reason: string,
): Promise<void> {
  const cert = await prisma.userCertificate.findFirst({
    where: { userId, serialNumber, status: 'ACTIVE' },
  });
  if (!cert) throw new Error(`Active certificate ${serialNumber} not found for user ${userId}`);

  const now = new Date();
  await prisma.$transaction([
    prisma.userCertificate.update({
      where: { id: cert.id },
      data: { status: 'REVOKED', revokedAt: now, revocationReason: reason },
    }),
    prisma.revokedCertificate.create({
      data: { serialNumber, revokedAt: now, reason },
    }),
  ]);
}

export async function isCertificateRevoked(serialNumber: string): Promise<boolean> {
  const revoked = await prisma.revokedCertificate.findUnique({ where: { serialNumber } });
  return revoked !== null;
}

export async function getRevokedSerials(): Promise<string[]> {
  const records = await prisma.revokedCertificate.findMany({ select: { serialNumber: true } });
  return records.map((r) => r.serialNumber);
}
