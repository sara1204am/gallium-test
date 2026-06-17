import { PrismaClient } from '@prisma/client';
import { env } from './env';
import { withAuditExtension } from './prisma-audit';
import { withSearchIndexExtension } from './prisma-search-index';
import { withSlowQueryLog } from './prisma-slow-query';

const globalForPrisma = globalThis as unknown as { prisma?: PrismaClient };

function createPrisma(): PrismaClient {
  const client = new PrismaClient({
    log: env.NODE_ENV === 'development' ? ['warn', 'error'] : ['error'],
  });
  return withSlowQueryLog(withSearchIndexExtension(withAuditExtension(client)));
}

export const prisma = globalForPrisma.prisma ?? createPrisma();

if (env.NODE_ENV !== 'production') globalForPrisma.prisma = prisma;
