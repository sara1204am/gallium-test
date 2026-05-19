import { Queue } from 'bullmq';
import { bullmqConnection } from '../redis';

export interface EntityAuditJobData {
  model: string;
  entityId: string;
  operation: 'create' | 'update' | 'delete';
  userId: string | null;
  diffJson: Record<string, unknown> | null;
}

export const entityAuditQueue = new Queue<EntityAuditJobData>('entity-audit', {
  connection: bullmqConnection.connection,
  defaultJobOptions: {
    attempts: 3,
    backoff: { type: 'exponential', delay: 1000 },
    removeOnComplete: { age: 3600 },
    removeOnFail: { age: 7 * 86400 },
  },
});
