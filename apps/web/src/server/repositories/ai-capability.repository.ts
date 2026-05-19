import type { PrismaClient } from '@prisma/client';

export async function findAllCapabilities(prisma: PrismaClient) {
  return prisma.ai_capability.findMany({ orderBy: [{ tier: 'asc' }, { key: 'asc' }] });
}

export async function findCapabilityByKey(prisma: PrismaClient, key: string) {
  return prisma.ai_capability.findUnique({ where: { key } });
}
