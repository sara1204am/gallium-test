// Minimal MinIO client for the worker. Read (get) is needed for the
// embed-dms-chunk and library-scan jobs; the orphan-cleanup sweep
// (scheduler/library-orphan-sweep.ts) additionally needs HeadObject and
// AbortMultipartUpload. Presign/put still live in apps/web.
import {
  AbortMultipartUploadCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  PutObjectCommand,
  S3Client,
} from '@aws-sdk/client-s3';
import type { Readable } from 'node:stream';
import { env } from './env';

const s3 = new S3Client({
  endpoint: env.MINIO_ENDPOINT,
  region: env.MINIO_REGION,
  forcePathStyle: true,
  credentials: { accessKeyId: env.MINIO_ACCESS_KEY, secretAccessKey: env.MINIO_SECRET_KEY },
});

export async function putFile(key: string, body: Buffer, contentType = 'application/octet-stream'): Promise<void> {
  await s3.send(
    new PutObjectCommand({ Bucket: env.MINIO_BUCKET, Key: key, Body: body, ContentType: contentType }),
  );
}

export async function getFile(key: string): Promise<Readable> {
  const resp = await s3.send(new GetObjectCommand({ Bucket: env.MINIO_BUCKET, Key: key }));
  if (!resp.Body) throw new Error(`storage.getFile: empty body for key ${key}`);
  return resp.Body as Readable;
}

/** True when an object exists at `key`; false on a 404/NotFound. */
export async function objectExists(key: string): Promise<boolean> {
  try {
    await s3.send(new HeadObjectCommand({ Bucket: env.MINIO_BUCKET, Key: key }));
    return true;
  } catch (err) {
    const name = (err as { name?: string }).name;
    const status = (err as { $metadata?: { httpStatusCode?: number } }).$metadata?.httpStatusCode;
    if (name === 'NotFound' || name === 'NoSuchKey' || status === 404) return false;
    throw err;
  }
}

/** Delete an object. Idempotent — S3/MinIO returns success even if absent. */
export async function deleteFile(key: string): Promise<void> {
  await s3.send(new DeleteObjectCommand({ Bucket: env.MINIO_BUCKET, Key: key }));
}

/** Abort an in-progress multipart upload, releasing any uploaded parts. */
export async function abortMultipartUpload(key: string, uploadId: string): Promise<void> {
  await s3.send(
    new AbortMultipartUploadCommand({ Bucket: env.MINIO_BUCKET, Key: key, UploadId: uploadId }),
  );
}
