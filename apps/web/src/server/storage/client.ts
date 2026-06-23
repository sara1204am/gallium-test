import { S3Client } from '@aws-sdk/client-s3';
import { storageEnv } from './env';

// `forcePathStyle` is required for MinIO (and most non-AWS S3-compatible
// backends). `region` is a placeholder MinIO ignores but the SDK requires.
export const s3Client = new S3Client({
  endpoint: storageEnv.MINIO_ENDPOINT,
  region: storageEnv.MINIO_REGION,
  forcePathStyle: true,
  credentials: {
    accessKeyId: storageEnv.MINIO_ACCESS_KEY,
    secretAccessKey: storageEnv.MINIO_SECRET_KEY,
  },
});

// Separate client used ONLY to sign presigned URLs handed to the browser. SigV4
// signs over the request host, so the signing endpoint must be the public host
// the browser will hit (MINIO_PUBLIC_ENDPOINT). When that is unset we reuse the
// internal client (correct for local dev where both are localhost:9000). Lazily
// built so a missing public endpoint never breaks server-side put/get.
export const presignClient: S3Client = storageEnv.MINIO_PUBLIC_ENDPOINT
  ? new S3Client({
      endpoint: storageEnv.MINIO_PUBLIC_ENDPOINT,
      region: storageEnv.MINIO_REGION,
      forcePathStyle: true,
      credentials: {
        accessKeyId: storageEnv.MINIO_ACCESS_KEY,
        secretAccessKey: storageEnv.MINIO_SECRET_KEY,
      },
    })
  : s3Client;
