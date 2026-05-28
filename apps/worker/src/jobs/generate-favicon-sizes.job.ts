import { Worker, type Job } from 'bullmq';
import sharp from 'sharp';
import {
  GetObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import type { Readable } from 'node:stream';
import { prisma } from '../prisma';
import { redis } from '../redis';
import { logger } from '../logger';
import { env } from '../env';

const FAVICON_SIZES = [512, 192, 180, 32, 16] as const;

export interface FaviconResizeJobData {
  sourceKey: string;
  userId: string;
}

const s3 = new S3Client({
  endpoint: env.MINIO_ENDPOINT,
  region: env.MINIO_REGION,
  forcePathStyle: true,
  credentials: {
    accessKeyId: env.MINIO_ACCESS_KEY,
    secretAccessKey: env.MINIO_SECRET_KEY,
  },
});

async function streamToBuffer(stream: Readable): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(Buffer.from(chunk as Uint8Array));
  return Buffer.concat(chunks);
}

export async function processFaviconResize(job: Job<FaviconResizeJobData>): Promise<void> {
  const { sourceKey, userId } = job.data;

  logger.info({ jobId: job.id, sourceKey }, 'generate-favicon-sizes: start');

  const obj = await s3.send(new GetObjectCommand({ Bucket: env.MINIO_BUCKET, Key: sourceKey }));
  if (!obj.Body) throw new Error('empty_source_body');
  const sourceBuffer = await streamToBuffer(obj.Body as Readable);
  const baseName = sourceKey.split('/').pop()?.replace(/\.[^.]+$/, '') ?? 'favicon';

  const sizes: Record<string, string> = {};
  for (const size of FAVICON_SIZES) {
    const png = await sharp(sourceBuffer).resize(size, size).png().toBuffer();
    const key = `system/favicon/sizes/${size}-${baseName}.png`;
    await s3.send(new PutObjectCommand({
      Bucket: env.MINIO_BUCKET,
      Key: key,
      Body: png,
      ContentType: 'image/png',
    }));
    sizes[String(size)] = key;
  }

  await prisma.system_setting.upsert({
    where: { key: 'branding_favicon_sizes' },
    create: { key: 'branding_favicon_sizes', value: sizes, updatedBy: userId },
    update: { value: sizes, updatedBy: userId },
  });

  await redis.del('system:settings:v1').catch(() => null);
  await redis.publish('system_settings:updated', '{}').catch(() => null);

  logger.info({ jobId: job.id, sourceKey }, 'generate-favicon-sizes: done');
}

export const generateFaviconSizesWorker = new Worker<FaviconResizeJobData>(
  'system-settings',
  async (job) => {
    if (job.name === 'generate-favicon-sizes') return processFaviconResize(job);
    logger.warn({ jobId: job.id, jobName: job.name }, 'generate-favicon-sizes: unknown job name');
  },
  { connection: redis, concurrency: 1 },
);

generateFaviconSizesWorker.on('failed', (job, err) => {
  logger.error({ err, jobId: job?.id }, 'generate-favicon-sizes job failed');
});
