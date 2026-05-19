import { PrismaClient } from '@prisma/client';
import { env } from './env';

const globalForPrismaReplica = globalThis as unknown as { prismaReplica?: PrismaClient };

function createPrismaReplica(): PrismaClient | null {
  if (!env.DATABASE_URL_REPLICA) return null;

  const client = new PrismaClient({
    datasources: {
      db: {
        url: env.DATABASE_URL_REPLICA,
      },
    },
    log: env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
  });
  return client;
}

export const prismaReplica = globalForPrismaReplica.prismaReplica ?? createPrismaReplica();

if (env.NODE_ENV !== 'production' && prismaReplica) {
  globalForPrismaReplica.prismaReplica = prismaReplica;
}
