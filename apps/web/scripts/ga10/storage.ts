// `ga10 storage ls` — list every object in the configured MinIO bucket.
import { ListObjectsV2Command } from '@aws-sdk/client-s3';
import { s3Client } from '../../src/server/storage/client';
import { storageEnv } from '../../src/server/storage/env';

export async function run(args: string[]): Promise<void> {
  const [sub] = args;
  if (sub !== 'ls') {
    console.error('Usage: ga10 storage ls');
    process.exitCode = 2;
    return;
  }
  let token: string | undefined;
  let total = 0;
  do {
    const r = await s3Client.send(
      new ListObjectsV2Command({ Bucket: storageEnv.MINIO_BUCKET, ContinuationToken: token }),
    );
    for (const obj of r.Contents ?? []) {
      total++;
      const size = obj.Size ?? 0;
      const dt = obj.LastModified?.toISOString() ?? '—';
      console.log(`  ${dt}  ${String(size).padStart(8)}  ${obj.Key ?? ''}`);
    }
    token = r.IsTruncated ? r.NextContinuationToken : undefined;
  } while (token);
  console.log(`${total} object${total === 1 ? '' : 's'} in ${storageEnv.MINIO_BUCKET}`);
}
