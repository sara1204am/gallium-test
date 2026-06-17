// Prisma extension — keeps the semantic search_index fresh on writes.
//
// On create/update/delete of an indexable model it enqueues a fire-and-forget
// `embed-search` job; the worker embeds + upserts (or removes) the row. The
// enqueue is cheap (a Redis add) so it never burdens the write path, and the
// embedding cost is paid in the worker. Beneficiaries are handled by their own
// `embed-beneficiary` queue (wired in beneficiary.service.ts); forms and reports
// are backfill-only (forms key on slug; reports are owner-scoped). Bulk
// updateMany/deleteMany are skipped — re-run `search:backfill` after bulk ops.

import type { PrismaClient } from '@prisma/client';
import { embedSearchQueue, type EmbedSearchJobData } from './queues/embed-search.queue';
import { logger } from './logger';

const INDEXED_MODELS = new Set<EmbedSearchJobData['entityType']>(['dms', 'office', 'user']);
const SINGLE_WRITE_OPS = new Set(['create', 'update', 'upsert', 'delete']);

// biome-ignore lint/suspicious/noExplicitAny: result/args shapes are model-dependent
function extractId(args: any, result: unknown): string | null {
  if (result && typeof result === 'object' && 'id' in result) {
    return String((result as Record<string, unknown>).id);
  }
  const whereId = args?.where?.id;
  return typeof whereId === 'string' ? whereId : null;
}

export function withSearchIndexExtension(prismaClient: PrismaClient): PrismaClient {
  const extended = prismaClient.$extends({
    query: {
      $allModels: {
        // biome-ignore lint/suspicious/noExplicitAny: $allOperations callback types are generic
        async $allOperations({ model, operation, args, query }: any) {
          const result = await query(args);

          const type = model as EmbedSearchJobData['entityType'] | undefined;
          if (!type || !INDEXED_MODELS.has(type) || !SINGLE_WRITE_OPS.has(operation)) {
            return result;
          }

          const entityId = extractId(args, result);
          if (entityId) {
            // A soft-delete is an `update` setting softDelete=true; the worker
            // re-fetches and removes it from the index when it's gone/deleted,
            // so we can always enqueue 'upsert' for non-delete ops.
            const op: EmbedSearchJobData['op'] = operation === 'delete' ? 'delete' : 'upsert';
            embedSearchQueue
              .add('embed', { entityType: type, entityId, op })
              .catch((err: unknown) => logger.warn({ err, type, entityId }, 'embed-search: enqueue failed'));
          }

          return result;
        },
      },
    },
  });
  return extended as unknown as PrismaClient;
}
