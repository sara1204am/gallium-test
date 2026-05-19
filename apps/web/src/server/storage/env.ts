import { z } from 'zod';

const schema = z.object({
  MINIO_ENDPOINT: z.string().url(),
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
