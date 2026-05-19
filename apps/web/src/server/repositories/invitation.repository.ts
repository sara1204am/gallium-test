import type { PrismaClient } from '@prisma/client';

export async function createInvitation(
  prisma: PrismaClient,
  data: {
    inviterId: string;
    email: string;
    tokenHash: string;
    roleId?: string;
    officeId?: string;
    expiresAt: Date;
  },
): Promise<string> {
  const row = await prisma.user_invitation.create({
    data: {
      inviterId: data.inviterId,
      email: data.email,
      tokenHash: data.tokenHash,
      roleId: data.roleId ?? null,
      officeId: data.officeId ?? null,
      expiresAt: data.expiresAt,
    },
    select: { id: true },
  });
  return row.id;
}

export async function findActiveByTokenHash(
  prisma: PrismaClient,
  tokenHash: string,
): Promise<{
  id: string;
  inviterId: string;
  email: string;
  roleId: string | null;
  officeId: string | null;
  expiresAt: Date;
} | null> {
  return prisma.user_invitation.findFirst({
    where: {
      tokenHash,
      consumedAt: null,
      expiresAt: { gt: new Date() },
    },
    select: {
      id: true,
      inviterId: true,
      email: true,
      roleId: true,
      officeId: true,
      expiresAt: true,
    },
  });
}

export async function consumeInvitation(prisma: PrismaClient, id: string): Promise<void> {
  await prisma.user_invitation.update({
    where: { id },
    data: { consumedAt: new Date() },
  });
}
