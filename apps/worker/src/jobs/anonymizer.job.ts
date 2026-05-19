import { Worker } from 'bullmq';
import OpenAI from 'openai';
import { z } from 'zod';
import { redis } from '../redis';
import { prisma } from '../prisma';
import { hub } from '../ws/hub';
import { logger } from '../logger';
import { env } from '../env';

const PII_FIELDS_SCHEMA = z.object({
  fields: z.array(z.string()),
  reason: z.string().optional(),
});

const REDACT_VALUE = '[REDACTED]';

const SENSITIVE_FIELDS: Record<string, string[]> = {
  beneficiary: ['email', 'phone', 'username', 'password', 'birthDate', 'photo'],
};

export interface AnonymizerJobData {
  logId: string;
  entityType: string;
  entityId: string;
  requestedBy: string;
}

async function detectPiiFields(entityType: string, record: Record<string, unknown>): Promise<string[]> {
  if (!env.OPENAI_API_KEY) {
    return SENSITIVE_FIELDS[entityType] ?? [];
  }

  const client = new OpenAI({ apiKey: env.OPENAI_API_KEY });
  const fieldNames = Object.keys(record).filter((k) => record[k] !== null && record[k] !== undefined);

  const response = await client.chat.completions.create({
    model: 'gpt-4o-mini',
    messages: [
      {
        role: 'system',
        content: 'You are a PII detection assistant. Given field names and sample values, identify which fields contain PII (personal identifiable information). Return JSON with a "fields" array of field names that contain PII.',
      },
      {
        role: 'user',
        content: JSON.stringify(
          Object.fromEntries(fieldNames.slice(0, 20).map((k) => [k, String(record[k]).slice(0, 50)])),
        ),
      },
    ],
    response_format: { type: 'json_object' },
    temperature: 0,
  });

  const raw = response.choices[0]?.message?.content ?? '{"fields":[]}';
  const parsed = PII_FIELDS_SCHEMA.safeParse(JSON.parse(raw));
  return parsed.success ? parsed.data.fields : (SENSITIVE_FIELDS[entityType] ?? []);
}

async function redactBeneficiary(entityId: string, fields: string[]): Promise<string[]> {
  const update: Record<string, unknown> = { updatedAt: Date.now() };
  const redacted: string[] = [];
  for (const field of fields) {
    if (field in update) continue;
    update[field] = REDACT_VALUE;
    redacted.push(field);
  }
  if (redacted.length > 0) {
    await prisma.beneficiary.update({ where: { id: entityId }, data: update });
  }
  return redacted;
}

export const anonymizerWorker = new Worker<AnonymizerJobData>(
  'anonymizer',
  async (job) => {
    const { logId, entityType, entityId, requestedBy } = job.data;
    await job.updateProgress(10);

    let record: Record<string, unknown> | null = null;
    if (entityType === 'beneficiary') {
      record = (await prisma.beneficiary.findUnique({ where: { id: entityId } })) as Record<string, unknown> | null;
    }

    if (!record) {
      await prisma.anonymizer_log.update({
        where: { id: logId },
        data: { status: 'FAILED', error: 'entity_not_found', completedAt: new Date() },
      });
      throw new Error(`entity_not_found: ${entityType}:${entityId}`);
    }

    await job.updateProgress(30);
    const detectedFields = await detectPiiFields(entityType, record);
    await job.updateProgress(60);

    let redactedFields: string[] = [];
    if (entityType === 'beneficiary') {
      redactedFields = await redactBeneficiary(entityId, detectedFields);
    }

    await job.updateProgress(90);

    await prisma.anonymizer_log.update({
      where: { id: logId },
      data: {
        status: 'DONE',
        fieldsRedacted: redactedFields,
        completedAt: new Date(),
      },
    });

    await job.updateProgress(100);

    hub.emit(`user:${requestedBy}`, 'job:done', {
      jobId: job.id,
      queue: 'anonymizer',
      result: { logId, entityId, fieldsRedacted: redactedFields },
    });

    logger.info({ jobId: job.id, entityId, redactedFields }, 'anonymizer: done');
  },
  { connection: redis, concurrency: 1 },
);

anonymizerWorker.on('failed', (job, err) => {
  logger.error({ err, jobId: job?.id }, 'anonymizer job failed');
});
