import { describe, it, expect, vi } from 'vitest';

// ─── Mocks (hoisted) ─────────────────────────────────────────────────────────

vi.mock('../logger', () => ({
  logger: { info: vi.fn(), warn: vi.fn(), error: vi.fn() },
}));

vi.mock('../env', () => ({
  env: {
    MINIO_ENDPOINT: 'http://minio:9000',
    MINIO_REGION: 'us-east-1',
    MINIO_ACCESS_KEY: 'minioadmin',
    MINIO_SECRET_KEY: 'minioadmin',
    MINIO_BUCKET: 'ga10-test',
  },
}));

const putCalls: unknown[] = [];
const minimalPng = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a,
]);

vi.mock('@aws-sdk/client-s3', () => {
  class GetObjectCommand { constructor(public input: unknown) {} }
  class PutObjectCommand { constructor(public input: unknown) {} }
  class S3Client {
    send(cmd: InstanceType<typeof GetObjectCommand> | InstanceType<typeof PutObjectCommand>) {
      if (cmd instanceof GetObjectCommand) {
        // eslint-disable-next-line @typescript-eslint/no-require-imports
        const { Readable } = require('node:stream') as typeof import('node:stream');
        const minPng = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
        return Promise.resolve({ Body: Readable.from([minPng]) });
      }
      if (cmd instanceof PutObjectCommand) {
        // AI: any allowed because the test captures raw mock call args for assertion
        putCalls.push((cmd as unknown as { input: unknown }).input);
        return Promise.resolve({});
      }
      return Promise.resolve({});
    }
  }
  return { S3Client, GetObjectCommand, PutObjectCommand, DeleteObjectCommand: class {} };
});

vi.mock('sharp', () => ({
  default: () => ({
    resize: () => ({ png: () => ({ toBuffer: async () => Buffer.from([0x01]) }) }),
  }),
}));

vi.mock('../prisma', () => ({
  prisma: {
    system_setting: {
      upsert: vi.fn().mockResolvedValue(undefined),
    },
  },
}));

vi.mock('../redis', () => ({
  redis: { del: vi.fn(async () => 1), publish: vi.fn(async () => 1) },
}));

// Worker mock — prevents BullMQ from connecting to Redis at module load
vi.mock('bullmq', () => ({
  Worker: class {
    on() { return this; }
  },
}));

import { processFaviconResize } from './generate-favicon-sizes.job';
import { prisma } from '../prisma';
import type { Job } from 'bullmq';

describe('processFaviconResize', () => {
  it('uploads 5 sizes and writes branding_favicon_sizes', async () => {
    // Reset putCalls
    putCalls.length = 0;

    const job = {
      id: 'test-job-1',
      name: 'generate-favicon-sizes',
      data: { sourceKey: 'system/favicon/abc-fav.png', userId: 'u1' },
    } as Job<{ sourceKey: string; userId: string }>;

    await processFaviconResize(job);

    // Should have uploaded 5 sizes to S3
    expect(putCalls).toHaveLength(5);

    // Should have upserted branding_favicon_sizes
    expect(prisma.system_setting.upsert).toHaveBeenCalledWith(
      expect.objectContaining({
        where: { key: 'branding_favicon_sizes' },
      }),
    );

    // Verify all 5 size keys are present in the upserted value
    const firstCall = vi.mocked(prisma.system_setting.upsert).mock.calls[0];
    expect(firstCall).toBeDefined();
    const upsertArg = firstCall![0] as {
      create: { value: Record<string, string> };
    };
    const keys = Object.keys(upsertArg.create.value).sort();
    expect(keys).toEqual(['16', '180', '192', '32', '512']);
  });
});
