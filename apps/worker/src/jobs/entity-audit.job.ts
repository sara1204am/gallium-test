import { Worker } from 'bullmq';
import { Prisma } from '@prisma/client';
import { redis } from '../redis';
import { prisma } from '../prisma';
import { logger } from '../logger';

interface EntityAuditJobData {
  model: string;
  entityId: string;
  operation: 'create' | 'update' | 'delete';
  userId: string | null;
  diffJson: Record<string, unknown> | null;
}

export const entityAuditWorker = new Worker<EntityAuditJobData>(
  'entity-audit',
  async (job) => {
    const { model, entityId, operation, userId, diffJson } = job.data;
    await prisma.entity_audit_log.create({
      data: { model, entityId, operation, userId, diffJson: diffJson !== null ? (diffJson as Prisma.InputJsonValue) : Prisma.JsonNull },
    });
    logger.debug({ model, entityId, operation }, 'entity-audit: wrote log');
  },
  {
    connection: redis,
    concurrency: 10,
  },
);

entityAuditWorker.on('failed', (job, err) => {
  logger.error({ err, jobId: job?.id }, 'entity-audit: job failed');
});
