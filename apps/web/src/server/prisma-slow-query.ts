import { AsyncLocalStorage } from 'node:async_hooks';
import type { PrismaClient } from '@prisma/client';
import { logger } from './logger';

const SLOW_QUERY_MS = 100;

export const queryRequestContext = new AsyncLocalStorage<{ requestId: string }>();

export function withSlowQueryLog(prismaClient: PrismaClient): PrismaClient {
  const extended = prismaClient.$extends({
    query: {
      $allModels: {
        // biome-ignore lint/suspicious/noExplicitAny: $allOperations callback types are generic
        async $allOperations({ model, operation, args, query }: any) {
          const start = performance.now();
          const result = await query(args);
          const durationMs = Math.round(performance.now() - start);

          if (durationMs >= SLOW_QUERY_MS) {
            const requestId = queryRequestContext.getStore()?.requestId;
            logger.warn(
              { model, operation, durationMs, ...(requestId && { requestId }) },
              'slow query detected',
            );
          }

          return result;
        },
      },
    },
  });
  return extended as unknown as PrismaClient;
}
