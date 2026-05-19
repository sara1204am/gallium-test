import type { PrismaClient } from '@prisma/client';

export async function getPreference(
  prisma: PrismaClient,
  userId: string,
  type: string,
  object: string,
): Promise<string | null> {
  const row = await prisma.user_configuration.findFirst({
    where: { userId, type, object },
    select: { paramA: true },
  });
  return row?.paramA ?? null;
}

export async function setPreference(
  prisma: PrismaClient,
  userId: string,
  type: string,
  object: string,
  value: string,
): Promise<void> {
  const existing = await prisma.user_configuration.findFirst({
    where: { userId, type, object },
    select: { id: true },
  });
  if (existing) {
    await prisma.user_configuration.update({
      where: { id: existing.id },
      data: { paramA: value },
    });
  } else {
    await prisma.user_configuration.create({
      data: { userId, type, object, paramA: value },
    });
  }
}
