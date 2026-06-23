import { z } from 'zod';

const schema = z.object({
  // Internal endpoint for server→MinIO traffic (put/get/head/delete). In prod
  // this is the in-cluster host (e.g. http://minio:9000), unreachable from a
  // browser.
  MINIO_ENDPOINT: z.string().url(),
  // Browser-reachable endpoint used ONLY to sign presigned GET/PUT URLs handed
  // to the client (avatars, DMS downloads). Must be the public HTTPS host that
  // the reverse proxy routes to MinIO with the SAME path-style layout
  // (/<bucket>/<key>), e.g. https://files.ga10.tutator.dev. When unset, presign
  // falls back to MINIO_ENDPOINT — fine for local dev (localhost:9000) but in
  // prod it bakes the internal host into the URL → ERR_NAME_NOT_RESOLVED in the
  // browser (the broken-avatar bug). SigV4 signs over the host, so this MUST be
  // the exact host the browser ultimately hits.
  MINIO_PUBLIC_ENDPOINT: z.string().url().optional(),
  MINIO_ACCESS_KEY: z.string().min(1),
  MINIO_SECRET_KEY: z.string().min(1),
  MINIO_BUCKET: z.string().min(1),
  MINIO_REGION: z.string().default('us-east-1'),
});

// Strip empty/whitespace-only env values so `MINIO_REGION=` falls back to
// its default instead of overriding it with `''`, and missing required
// vars report "Required" rather than a confusing "too small" error.
function withoutEmptyValues(source: NodeJS.ProcessEnv): Record<string, string | undefined> {
  const out: Record<string, string | undefined> = {};
  for (const [k, v] of Object.entries(source)) {
    out[k] = typeof v === 'string' && v.trim() === '' ? undefined : v;
  }
  return out;
}

let _cache: z.infer<typeof schema> | undefined;
function getStorageEnv(): z.infer<typeof schema> {
  if (!_cache) _cache = schema.parse(withoutEmptyValues(process.env));
  return _cache;
}

export const storageEnv: z.infer<typeof schema> = new Proxy({} as z.infer<typeof schema>, {
  get: (_t, key) => getStorageEnv()[key as keyof z.infer<typeof schema>],
});
export type StorageEnv = z.infer<typeof schema>;
