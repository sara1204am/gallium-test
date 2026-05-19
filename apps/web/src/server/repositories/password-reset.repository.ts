import type { PrismaClient } from '@prisma/client';

export async function createResetToken(
  prisma: PrismaClient,
  userId: string,
  tokenHash: string,
  expiresAt: Date,
  ipAddress?: string,
) {
  return prisma.password_reset_token.create({
    data: { userId, tokenHash, expiresAt, ipAddress: ipAddress ?? null },
  });
}

export async function findActiveByTokenHash(prisma: PrismaClient, tokenHash: string) {
  return prisma.password_reset_token.findFirst({
    where: {
      tokenHash,
      consumedAt: null,
      expiresAt: { gt: new Date() },
    },
  });
}

export async function consumeResetToken(prisma: PrismaClient, id: string) {
  await prisma.password_reset_token.update({
    where: { id },
    data: { consumedAt: new Date() },
  });
}
