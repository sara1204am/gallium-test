import { z } from 'zod';

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  WORKER_PORT: z.coerce.number().int().positive().default(4400),
  WS_PATH: z.string().default('/ws'),
  REDIS_URL: z.string().url(),
  DATABASE_URL: z.string().url(),
  JWT_SECRET: z.string().min(32),
  LOG_LEVEL: z.enum(['trace', 'debug', 'info', 'warn', 'error']).default('info'),
  SMTP_HOST: z.string().default('localhost'),
  SMTP_PORT: z.coerce.number().int().positive().default(1025),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  SMTP_FROM: z.string().default('no-reply@ga10.local'),
  // MinIO — required by embed-dms-chunk job to read uploaded files.
  MINIO_ENDPOINT: z.string().url(),
  MINIO_ACCESS_KEY: z.string().min(1),
  MINIO_SECRET_KEY: z.string().min(1),
  MINIO_BUCKET: z.string().min(1).default('ga10-dms'),
  MINIO_REGION: z.string().default('us-east-1'),
  // Virus scanner — `library-scan` job. `stub` (default) needs nothing and
  // flags the EICAR test pattern; `clamav` connects to the ClamAV daemon.
  FILE_SCANNER: z.enum(['clamav', 'stub']).default('stub'),
  CLAMAV_HOST: z.string().min(1).default('localhost'),
  CLAMAV_PORT: z.coerce.number().int().positive().default(3310),
  // OpenAI — required by embedding jobs. Optional so the worker starts without
  // the key; jobs simply fail-fast if embedding is attempted without it.
  OPENAI_API_KEY: z.string().min(1).optional(),
  OPENAI_EMBEDDING_MODEL: z.string().default('text-embedding-3-small'),
  AI_MODEL: z.string().default('gpt-4o-mini'),
  // Model used by the nightly log-insights job. Falls back to AI_MODEL via the
  // job's own default; declared here so the env validator does not strip it
  // from process.env (Zod ignores unknown keys, but documenting it keeps the
  // single source-of-truth in this schema).
  OPENAI_LOGS_MODEL: z.string().optional(),
  // Puppeteer — path to system Chromium; if unset, Puppeteer looks for its own bundled browser.
  CHROMIUM_PATH: z.string().optional(),
  // Helpdesk — set HELPDESK_PROVIDER=freshdesk|zendesk|none (default: none)
  HELPDESK_PROVIDER: z.enum(['freshdesk', 'zendesk', 'none']).default('none'),
  FRESHDESK_API_KEY: z.string().optional(),
  FRESHDESK_DOMAIN: z.string().optional(),
  ZENDESK_API_KEY: z.string().optional(),
  ZENDESK_SUBDOMAIN: z.string().optional(),
  ZENDESK_EMAIL: z.string().optional(),
});

// `.env` files commonly contain `KEY=` with no value, which parses to `''`
// not `undefined` — so an optional `.min(1)` field fails instead of being
// treated as absent. Strip empty/whitespace-only values before parsing.
function withoutEmptyValues(source: NodeJS.ProcessEnv): Record<string, string | undefined> {
  const out: Record<string, string | undefined> = {};
  for (const [k, v] of Object.entries(source)) {
    out[k] = typeof v === 'string' && v.trim() === '' ? undefined : v;
  }
  return out;
}

export const env = schema.parse(withoutEmptyValues(process.env));
