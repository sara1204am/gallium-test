import {
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
} from '@aws-sdk/client-s3';
import { getSignedUrl } from '@aws-sdk/s3-request-presigner';
import type { Readable } from 'node:stream';
import { s3Client, presignClient } from './client';
import { storageEnv } from './env';

export interface Storage {
  put(key: string, body: Buffer | Readable, mime: string): Promise<{ key: string; etag: string }>;
  get(key: string): Promise<Readable>;
  delete(key: string): Promise<void>;
  presign(key: string, op: 'put' | 'get', ttlSec: number): Promise<string>;
  exists(key: string): Promise<boolean>;
}

class MinioStorage implements Storage {
  async put(key: string, body: Buffer | Readable, mime: string) {
    const resp = await s3Client.send(
      new PutObjectCommand({
        Bucket: storageEnv.MINIO_BUCKET,
        Key: key,
        Body: body,
        ContentType: mime,
      }),
    );
    return { key, etag: resp.ETag?.replaceAll('"', '') ?? '' };
  }

  async get(key: string): Promise<Readable> {
    const resp = await s3Client.send(
      new GetObjectCommand({ Bucket: storageEnv.MINIO_BUCKET, Key: key }),
    );
    if (!resp.Body) throw new Error(`storage.get: empty body for key ${key}`);
    return resp.Body as Readable;
  }

  async delete(key: string): Promise<void> {
    await s3Client.send(
      new DeleteObjectCommand({ Bucket: storageEnv.MINIO_BUCKET, Key: key }),
    );
  }

  async presign(key: string, op: 'put' | 'get', ttlSec: number): Promise<string> {
    const command =
      op === 'put'
        ? new PutObjectCommand({ Bucket: storageEnv.MINIO_BUCKET, Key: key })
        : new GetObjectCommand({ Bucket: storageEnv.MINIO_BUCKET, Key: key });
    // Sign with the browser-reachable endpoint (MINIO_PUBLIC_ENDPOINT) so the
    // URL host resolves from the client; falls back to the internal client when
    // unset (local dev).
    return getSignedUrl(presignClient, command, { expiresIn: ttlSec });
  }

  async exists(key: string): Promise<boolean> {
    try {
      await s3Client.send(
        new HeadObjectCommand({ Bucket: storageEnv.MINIO_BUCKET, Key: key }),
      );
      return true;
    } catch (e: unknown) {
      const err = e as { name?: string; $metadata?: { httpStatusCode?: number } };
      if (err?.name === 'NotFound' || err?.$metadata?.httpStatusCode === 404) {
        return false;
      }
      throw e;
    }
  }
}

export const storage: Storage = new MinioStorage();

/** Collect a Readable (e.g. the body returned by `storage.get`) into a Buffer. */
export async function streamToBuffer(stream: Readable): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of stream) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array));
  }
  return Buffer.concat(chunks);
}
