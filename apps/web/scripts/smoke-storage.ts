// Smoke test for the Storage adapter. Equivalent to
// `aws s3 ls --endpoint http://localhost:9000` + a put/exists/delete cycle.
// Run: `pnpm smoke:storage` (from apps/web).
import { ListBucketsCommand } from '@aws-sdk/client-s3';
import { s3Client, storage } from '../src/server/storage';
import { storageEnv } from '../src/server/storage/env';

async function main() {
  const list = await s3Client.send(new ListBucketsCommand({}));
  const buckets = list.Buckets?.map((b) => b.Name).filter(Boolean) ?? [];
  console.log(`Buckets visible to ${storageEnv.MINIO_ACCESS_KEY}@${storageEnv.MINIO_ENDPOINT}:`);
  for (const b of buckets) console.log(`  - ${b}`);
  if (!buckets.includes(storageEnv.MINIO_BUCKET)) {
    throw new Error(`Configured bucket "${storageEnv.MINIO_BUCKET}" not found.`);
  }

  const key = `smoke/storage-adapter-${Date.now()}.txt`;
  const { etag } = await storage.put(key, Buffer.from('hello from smoke test'), 'text/plain');
  console.log(`put(${key}) → etag ${etag}`);

  const exists = await storage.exists(key);
  console.log(`exists(${key}) = ${exists}`);
  if (!exists) throw new Error('exists() returned false after put()');

  const presigned = await storage.presign(key, 'get', 60);
  console.log(`presign(${key}, 'get', 60) → ${presigned.slice(0, 80)}…`);

  await storage.delete(key);
  const existsAfter = await storage.exists(key);
  console.log(`exists(${key}) after delete = ${existsAfter}`);
  if (existsAfter) throw new Error('exists() returned true after delete()');

  console.log('OK — round-trip complete.');
}

main().catch((e) => {
  console.error(e);
  process.exit(1);
});
