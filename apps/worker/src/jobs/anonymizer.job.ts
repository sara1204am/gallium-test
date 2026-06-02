import { Worker } from 'bullmq';
import { Prisma } from '@prisma/client';
import { redis } from '../redis';
import { prisma } from '../prisma';
import { hub } from '../ws/hub';
import { logger } from '../logger';
import {
  buildRedactionUpdate,
  intersectFields,
  isAnonymizerEntityType,
  staticPiiFieldsFor,
  type AnonymizerEntityType,
} from '@ga10/shared/types/anonymizer';

export interface AnonymizerJobData {
  logId: string;
  entityType: string;
  entityId: string;
  requestedBy: string;
  fields?: string[];
}

const QUEUE = 'anonymizer';

async function fetchRecord(
  entityType: AnonymizerEntityType,
  entityId: string,
): Promise<Record<string, unknown> | null> {
  if (entityType === 'beneficiary') {
    return prisma.beneficiary.findUnique({ where: { id: entityId } }) as Promise<Record<string, unknown> | null>;
  }
  if (entityType === 'user') {
    return prisma.user.findUnique({ where: { id: entityId } }) as Promise<Record<string, unknown> | null>;
  }
  return prisma.office.findUnique({ where: { id: entityId } }) as Promise<Record<string, unknown> | null>;
}

async function redact(
  entityType: AnonymizerEntityType,
  entityId: string,
  fields: string[],
): Promise<string[]> {
  const { update, redacted } = buildRedactionUpdate(entityType, fields);
  if (redacted.length === 0) return [];
  update.updatedAt = Date.now(); // updatedAt is Float (epoch ms) repo-wide
  if (entityType === 'beneficiary') {
    await prisma.beneficiary.update({ where: { id: entityId }, data: update as Prisma.beneficiaryUncheckedUpdateInput });
  } else if (entityType === 'user') {
    await prisma.user.update({ where: { id: entityId }, data: update as Prisma.userUncheckedUpdateInput });
  } else {
    await prisma.office.update({ where: { id: entityId }, data: update as Prisma.officeUncheckedUpdateInput });
  }
  return redacted;
}

export const anonymizerWorker = new Worker<AnonymizerJobData>(
  QUEUE,
  async (job) => {
    const { logId, entityType, entityId, requestedBy } = job.data;
    const channel = `user:${requestedBy}`;

    const emitProgress = async (progress: number): Promise<void> => {
      await job.updateProgress(progress);
      hub.emit(channel, 'job:progress', { jobId: job.id, queue: QUEUE, progress });
    };
    const setStatus = (status: string): Promise<unknown> =>
      prisma.anonymizer_log.update({ where: { id: logId }, data: { status } });

    const fail = async (error: string): Promise<never> => {
      await prisma.anonymizer_log.update({
        where: { id: logId },
        data: { status: 'FAILED', error, completedAt: new Date() },
      });
      hub.emit(channel, 'job:failed', { jobId: job.id, queue: QUEUE, error });
      throw new Error(`${error}: ${entityType}:${entityId}`);
    };

    await emitProgress(10);

    if (!isAnonymizerEntityType(entityType)) return fail('unsupported_entity_type');

    const record = await fetchRecord(entityType, entityId);
    if (!record) return fail('entity_not_found');

    await setStatus('DETECTING');
    await emitProgress(35);

    // The user already selected fields in the UI; fall back to the static PII map.
    const requested = job.data.fields?.length ? job.data.fields : staticPiiFieldsFor(entityType);
    const fields = intersectFields(entityType, requested);

    await setStatus('REDACTING');
    await emitProgress(70);

    const redactedFields = await redact(entityType, entityId, fields);

    await prisma.anonymizer_log.update({
      where: { id: logId },
      data: { status: 'DONE', fieldsRedacted: redactedFields, completedAt: new Date() },
    });
    await emitProgress(100);

    hub.emit(channel, 'job:done', {
      jobId: job.id,
      queue: QUEUE,
      result: { logId, entityId, fieldsRedacted: redactedFields },
    });

    logger.info({ jobId: job.id, entityType, entityId, redactedFields }, 'anonymizer: done');
  },
  { connection: redis, concurrency: 1 },
);

anonymizerWorker.on('failed', (job, err) => {
  logger.error({ err, jobId: job?.id }, 'anonymizer job failed');
});
