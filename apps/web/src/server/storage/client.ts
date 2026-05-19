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
