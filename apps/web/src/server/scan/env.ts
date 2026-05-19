// Zod-validated scanner env. Owned by LU-3 (Library Upload, Wave 1).
//
// `FILE_SCANNER` selects the implementation in `index.ts`:
//   - `stub`   (default) — no external dependency; safe for dev/test/CI.
//   - `clamav` — TCP to a ClamAV daemon (the `clamav` docker-compose service).
//
// Mirrors the empty-value stripping pattern of `storage/env.ts` so a bare
// `CLAMAV_HOST=` in a `.env` file falls back to its default instead of `''`.

import { z } from 'zod';

const schema = z.object({
  FILE_SCANNER: z.enum(['clamav', 'stub']).default('stub'),
  CLAMAV_HOST: z.string().min(1).default('localhost'),
  CLAMAV_PORT: z.coerce.number().int().positive().default(3310),
});

// Strip empty/whitespace-only values so `CLAMAV_HOST=` (no value) parses as
// absent and falls back to the default, rather than failing `.min(1)`.
function withoutEmptyValues(source: NodeJS.ProcessEnv): Record<string, string | undefined> {
  const out: Record<string, string | undefined> = {};
  for (const [k, v] of Object.entries(source)) {
    out[k] = typeof v === 'string' && v.trim() === '' ? undefined : v;
  }
  return out;
}

let _cache: z.infer<typeof schema> | undefined;
function getScanEnv(): z.infer<typeof schema> {
  if (!_cache) _cache = schema.parse(withoutEmptyValues(process.env));
  return _cache;
}

export const scanEnv: z.infer<typeof schema> = new Proxy({} as z.infer<typeof schema>, {
  get: (_t, key) => getScanEnv()[key as keyof z.infer<typeof schema>],
});

export type ScanEnv = z.infer<typeof schema>;
