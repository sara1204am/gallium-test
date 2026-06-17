import { Queue } from 'bullmq';
import { bullmqConnection } from '../redis';

// Generic incremental search-index job. Enqueued by the Prisma search-index
// extension on writes to indexable entities; the worker embeds + upserts (or
// removes) the row in search_index. Beneficiaries keep their dedicated
// `embed-beneficiary` queue; this covers the rest.
export interface EmbedSearchJobData {
  entityType: 'dms' | 'office' | 'user';
  entityId: string;
  op: 'upsert' | 'delete';
}

export const embedSearchQueue = new Queue<EmbedSearchJobData>('embed-search', {
  connection: bullmqConnection.connection,
  defaultJobOptions: {
    attempts: 5,
    backoff: { type: 'exponential', delay: 2000 },
    removeOnComplete: { age: 3600 },
    removeOnFail: { age: 7 * 86400 },
  },
});
