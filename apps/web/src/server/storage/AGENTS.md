# AGENTS.md — apps/web/src/server/storage

`Storage` adapter for the DMS. MinIO across all tiers (dev + prod).

## Files

- `env.ts` — Zod-validated `MINIO_*` env (endpoint, creds, bucket, region).
- `client.ts` — `S3Client` configured for MinIO (`forcePathStyle: true`).
- `storage.ts` — `Storage` interface + `MinioStorage` implementation.
- `index.ts` — re-exports.
- `multipart.ts` — **LU-2** S3 multipart helpers that import `s3Client` directly (the `Storage` interface is locked — these are NOT on the interface). Exports: `createMultipartUpload`, `presignUploadPart`, `completeMultipartUpload`, `abortMultipartUpload`, `listParts`, `headObject`, `getObjectRange`.

## Public surface

```typescript
import { storage } from '@/server/storage';
await storage.put(key, body, mime);
await storage.presign(key, 'put', 900);
```

Interface is locked in `.claude/rules/storage.md`. Do not add methods to the
public `Storage` type; introduce a separate helper if needed.

## Conventions

- Server-only. Never import from a `'use client'` component.
- Keys must follow `{tenant}/{entity}/{entityId}/{uuid}-{filename}` per
  `.claude/rules/storage.md` §Key Conventions. Strip `..` and slashes before
  composing.
- Errors are S3 SDK errors — wrap them at the service layer with `HttpError`
  subclasses, not here.

## CORS — ETag exposure for browser multipart uploads (REQUIRED)

The Library Upload multipart client PUTs each part directly to a presigned
MinIO URL from the browser and reads the `ETag` **response header** to assemble
the `CompleteMultipartUpload` call (`apps/web/src/hooks/useLibraryUpload.ts`,
`putWithProgress`). A browser can only read a response header on a cross-origin
request if the server returns it in `Access-Control-Expose-Headers`.

The bucket therefore **must** carry a CORS rule with `ExposeHeader: ["ETag"]`.
In dev this is applied by the `minio-init` service in `docker-compose.yml`
(`mc cors set ga10/ga10-dms …`). In any other environment (staging/prod), the
operator must apply the equivalent CORS configuration to the bucket — otherwise
every multipart upload fails at the `complete` step with empty ETags. Single-PUT
uploads are unaffected (they need no ETag from the client).

## Smoke

`pnpm smoke:storage` runs `scripts/smoke-storage.ts`: lists buckets, does a
put/exists/delete round-trip against the configured bucket.
