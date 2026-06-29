import { z } from 'zod';

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  WORKER_PORT: z.coerce.number().int().positive().default(4400),
  WS_PATH: z.string().default('/ws'),
  REDIS_URL: z.string().url(),
  DATABASE_URL: z.string().url(),
  // IMP-3: staff/portal JWT secret split. The WS upgrade verifier
  // (ws/verify-token.ts) signs/verifies the STAFF audience, so it prefers
  // JWT_SECRET_STAFF and falls back to the legacy shared JWT_SECRET during the
  // Tier 1 deprecation window. Both are optional; the verifier resolves the
  // effective secret as `JWT_SECRET_STAFF ?? JWT_SECRET`.
  JWT_SECRET_STAFF: z.string().min(32).optional(),
  JWT_SECRET_PORTAL: z.string().min(32).optional(),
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
  // Worker→web internal calls (resolve report data). Must match web's value.
  INTERNAL_API_SECRET: z.string().optional(),
  NEXT_PUBLIC_APP_URL: z.string().optional(),
  // Public base URL used ONLY for download links embedded in delivered emails
  // (broadcast/subscription). Decoupled from NEXT_PUBLIC_APP_URL because that
  // one must be reachable FROM the worker (host.docker.internal) for internal
  // calls, whereas this one must be reachable from the RECIPIENT's browser
  // (e.g. localhost in dev, or the public domain / tunnel URL in prod).
  REPORT_PUBLIC_URL: z.string().optional(),
  // HMAC secret for outbound report webhooks (subscriptions + broadcasts).
  // Recipients verify the `X-Ga10-Signature` header with this. Falls back to
  // JWT_SECRET if unset so deliveries are always signed.
  WEBHOOK_SIGNING_SECRET: z.string().optional(),
  // Virus scanner — `library-scan` job. `stub` (default) needs nothing and
  // flags the EICAR test pattern; `clamav` connects to the ClamAV daemon.
  FILE_SCANNER: z.enum(['clamav', 'stub']).default('stub'),
  CLAMAV_HOST: z.string().min(1).default('localhost'),
  CLAMAV_PORT: z.coerce.number().int().positive().default(3310),
  // Unified AI config (mirrors apps/web/src/server/ai/env.ts). One model +
  // key + base URL drives every AI call; any OpenAI-compatible endpoint works.
  // Legacy OPENAI_*/ANTHROPIC_* are accepted as fallbacks so old .env files
  // keep working.
  AI_MODEL: z.string().optional(),
  AI_KEY: z.string().optional(),
  AI_BASE_URL: z.string().optional(),
  AI_EMBEDDING_MODEL: z.string().optional(),
  // Embedding override — embeddings may live on a different provider than chat
  // (e.g. chat via a gateway, embeddings via Google AI Studio). Mirrors
  // apps/web/src/server/ai/env.ts. Each falls back to its AI_* counterpart.
  AI_EMBEDDING_KEY: z.string().optional(),
  AI_EMBEDDING_BASE_URL: z.string().optional(),
  AI_EMBEDDING_DIMS: z.coerce.number().int().positive().default(1536),
  // Legacy fallbacks (deprecated).
  OPENAI_API_KEY: z.string().optional(),
  OPENAI_BASE_URL: z.string().optional(),
  OPENAI_EMBEDDING_MODEL: z.string().optional(),
  ANTHROPIC_API_KEY: z.string().optional(),
  OPENAI_LOGS_MODEL: z.string().optional(),
  // Puppeteer — path to system Chromium; if unset, Puppeteer looks for its own bundled browser.
  CHROMIUM_PATH: z.string().optional(),
  // Report generation
  REPORT_JOB_TIMEOUT_MS: z.coerce.number().int().positive().default(120000),
  // Helpdesk — set HELPDESK_PROVIDER=freshdesk|zendesk|none (default: none)
  HELPDESK_PROVIDER: z.enum(['freshdesk', 'zendesk', 'none']).default('none'),
  FRESHDESK_API_KEY: z.string().optional(),
  FRESHDESK_DOMAIN: z.string().optional(),
  ZENDESK_API_KEY: z.string().optional(),
  ZENDESK_SUBDOMAIN: z.string().optional(),
  ZENDESK_EMAIL: z.string().optional(),
  // Scheduler toggles — set to "true" to enable individual automatic jobs.
  // All default to "false" (disabled). Jobs marked [LLM] call the language model.
  SCHEDULER_LIBRARY_EXPIRY_ENABLED: z
    .union([z.literal('true'), z.literal('false')])
    .default('false')
    .transform((v) => v === 'true'),
  SCHEDULER_CONSENT_EXPIRY_ENABLED: z
    .union([z.literal('true'), z.literal('false')])
    .default('false')
    .transform((v) => v === 'true'),
  SCHEDULER_LIBRARY_ORPHAN_SWEEP_ENABLED: z
    .union([z.literal('true'), z.literal('false')])
    .default('false')
    .transform((v) => v === 'true'),
  SCHEDULER_RETENTION_ENABLED: z
    .union([z.literal('true'), z.literal('false')])
    .default('false')
    .transform((v) => v === 'true'),
  SCHEDULER_REFRESH_VIEWS_ENABLED: z
    .union([z.literal('true'), z.literal('false')])
    .default('false')
    .transform((v) => v === 'true'),
  SCHEDULER_AI_SPIKE_DETECT_ENABLED: z
    .union([z.literal('true'), z.literal('false')])
    .default('false')
    .transform((v) => v === 'true'),
  SCHEDULER_AI_EVAL_NIGHTLY_ENABLED: z
    .union([z.literal('true'), z.literal('false')])
    .default('false')
    .transform((v) => v === 'true'),
  SCHEDULER_LOG_INSIGHTS_NIGHTLY_ENABLED: z
    .union([z.literal('true'), z.literal('false')])
    .default('false')
    .transform((v) => v === 'true'),
  // Finalizes broadcasts stuck in`running` with no progress (e.g. worker offline)
  // so they stop hanging at "running · 0 sent". Safe to enable in any environment.
  SCHEDULER_BROADCAST_REAPER_ENABLED: z
    .union([z.literal('true'), z.literal('false')])
    .default('false')
    .transform((v) => v === 'true'),
  SCHEDULER_BUG_REPORT_DIGEST_ENABLED: z
    .union([z.literal('true'), z.literal('false')])
    .default('false')
    .transform((v) => v === 'true'),
  SCHEDULER_ALERT_SCHEDULED_ENABLED: z
    .union([z.literal('true'), z.literal('false')])
    .default('false')
    .transform((v) => v === 'true'),
  // Queue producer toggle (worker-side).
  QUEUE_REPORT_SUMMARY_ENABLED: z
    .union([z.literal('true'), z.literal('false')])
    .default('false')
    .transform((v) => v === 'true'),
  QUEUE_FORM_ENGINE_PIVOT_REFRESH_ENABLED: z
    .union([z.literal('true'), z.literal('false')])
    .default('false')
    .transform((v) => v === 'true'),
  QUEUE_FORM_ENGINE_EXPORT_ENABLED: z
    .union([z.literal('true'), z.literal('false')])
    .default('false')
    .transform((v) => v === 'true'),
  SCHEDULER_PIVOT_SWEEP_ENABLED: z
    .union([z.literal('true'), z.literal('false')])
    .default('false')
    .transform((v) => v === 'true'),
  // Portal v2 lifecycle schedulers.
  SCHEDULER_PORTAL_ANONYMIZER_ENABLED: z
    .union([z.literal('true'), z.literal('false')])
    .default('false')
    .transform((v) => v === 'true'),
  SCHEDULER_PORTAL_FORM_DUE_NOTIFY_ENABLED: z
    .union([z.literal('true'), z.literal('false')])
    .default('false')
    .transform((v) => v === 'true'),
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

function firstNonEmpty(...vals: Array<string | undefined>): string | undefined {
  for (const v of vals) {
    if (typeof v === 'string' && v.trim() !== '') return v.trim();
  }
  return undefined;
}

// A base URL may be pasted as a full endpoint; the OpenAI SDK wants the base.
function normalizeBaseUrl(raw: string | undefined): string | undefined {
  if (!raw) return undefined;
  let url = raw.trim();
  if (!url) return undefined;
  url = url.replace(/\/(chat\/completions|responses|completions|embeddings)\/?$/i, '');
  url = url.replace(/\/+$/, '');
  return url || undefined;
}

const parsed = schema.parse(withoutEmptyValues(process.env));

// Resolve the canonical AI config once, applying legacy fallbacks. The rest of
// the worker reads `env.AI_KEY` / `env.AI_BASE_URL` / `env.AI_MODEL` /
// `env.AI_EMBEDDING_MODEL`.
export const env = {
  ...parsed,
  AI_MODEL: firstNonEmpty(parsed.AI_MODEL, parsed.OPENAI_LOGS_MODEL) ?? 'gpt-4o-mini',
  AI_KEY: firstNonEmpty(parsed.AI_KEY, parsed.OPENAI_API_KEY, parsed.ANTHROPIC_API_KEY),
  AI_BASE_URL: normalizeBaseUrl(firstNonEmpty(parsed.AI_BASE_URL, parsed.OPENAI_BASE_URL)),
  AI_EMBEDDING_MODEL:
    firstNonEmpty(parsed.AI_EMBEDDING_MODEL, parsed.OPENAI_EMBEDDING_MODEL) ?? 'text-embedding-3-small',
  AI_EMBEDDING_KEY: firstNonEmpty(
    parsed.AI_EMBEDDING_KEY,
    parsed.AI_KEY,
    parsed.OPENAI_API_KEY,
    parsed.ANTHROPIC_API_KEY,
  ),
  AI_EMBEDDING_BASE_URL: normalizeBaseUrl(
    firstNonEmpty(parsed.AI_EMBEDDING_BASE_URL, parsed.AI_BASE_URL, parsed.OPENAI_BASE_URL),
  ),
  AI_EMBEDDING_DIMS: parsed.AI_EMBEDDING_DIMS,
};
