// Zod-validated server env. Loaded from the workspace-root /.env via
// dotenv-cli (`dotenv -e ../../.env --`) wrapping every package.json script
// that needs env (next dev/build/start, prisma:*, db:*, smoke:*, forge,
// test:e2e). Storage env lives separately in `src/server/storage/env.ts`.
import { z } from 'zod';

const schema = z.object({
  NODE_ENV: z.enum(['development', 'test', 'production']).default('development'),
  DATABASE_URL: z.string().url(),
  // Optional read replica — set to route heavy reads off the primary
  // (StatsRepository, SemanticSearchEngine). Unset = single-DB mode.
  DATABASE_URL_REPLICA: z.string().url().optional(),
  REDIS_URL: z.string().url(),

  // IMP-3: JWT secret split. Staff and portal now have dedicated secrets; the
  // legacy JWT_SECRET is kept as a dev-only fallback during the Tier 1
  // deprecation window and is removed in Tier 2 (Q3 2026). All three are
  // optional in the schema so the runtime guards in `auth/jwt.ts` and
  // `auth/portal-jwt.ts` can enforce the "at least one" invariant per module.
  JWT_SECRET_STAFF: z.string().min(32).optional(),
  JWT_SECRET_PORTAL: z.string().min(32).optional(),
  /**
   * DEPRECATED: usa JWT_SECRET_STAFF y JWT_SECRET_PORTAL. Se eliminará en
   * Tier 2 (Q3 2026). En Tier 1 se acepta como fallback de dev.
   */
  JWT_SECRET: z.string().min(32).optional(),
  // MIN-2: portal access token TTL. Reduced from '1d' to '8h' to shrink the
  // stolen-cookie blast radius. Only consumed by the portal token signer
  // (portal-jwt.ts) and the portal session row `expiresAt` mirror
  // (portal-auth.service.ts); the staff access token is short-lived
  // (ACCESS_TOKEN_TTL_SEC, default 15 min) and is silently rotated by the
  // opaque DB-backed refresh flow.
  // TODO(MIN-2 / Tier 2): extend the opaque DB-backed refresh system to the
  // portal flow so the access TTL can be shortened further (15 min like
  // staff) without forcing the user to log in 3x/day. Until then, 8h is the
  // best balance between UX and blast radius. ADR-lite follows inline at
  // portal-jwt.ts.
  JWT_EXPIRES_IN: z.string().default('8h'),
  JWT_REFRESH_EXPIRES_IN: z.string().default('7d'),
  // Sync v2 (F4) — opaque DB-backed refresh tokens. The access JWT drops to
  // 15 min and is silently refreshed (lib/auth/refresh-client.ts); the opaque
  // refresh token lives 30 d and rotates on every use.
  ACCESS_TOKEN_TTL_SEC: z.coerce.number().int().positive().default(900),
  REFRESH_TOKEN_TTL_DAYS: z.coerce.number().int().positive().default(30),
  // Rotation grace: a refresh token revoked by an *immediately preceding*
  // rotation (reason='rotated') that is presented again WITHIN this window is a
  // benign concurrent/duplicate use of the same legitimate client — a second
  // browser window (incognito shares cookies), the two client refresh
  // single-flights, the sync engine + UI both hitting a 401 at access-token
  // expiry, or a network retry. The server mints a sibling token in the same
  // family instead of cascade-revoking the family (which logged users out
  // spuriously). Only a token revoked OUTSIDE this window — or for any reason
  // other than a clean rotation — is treated as stolen-token replay. Keep this
  // short: it is the window during which a stolen just-rotated token would also
  // be honored once.
  REFRESH_ROTATION_GRACE_SEC: z.coerce.number().int().nonnegative().default(30),

  // MIN-1: token / code TTLs. Were hardcoded inside each service; now
  // configurable so production can tighten/loosen without a code change.
  // Defaults match the previous hardcoded values exactly.
  PASSWORD_RESET_TTL_MIN: z.coerce.number().int().positive().default(60),
  INVITE_EXPIRES_HOURS: z.coerce.number().int().positive().default(48),
  PORTAL_VERIFY_EMAIL_TTL_HOURS: z.coerce.number().int().positive().default(24),
  PORTAL_RESET_PASSWORD_TTL_MIN: z.coerce.number().int().positive().default(60),
  PASSKEY_RECOVERY_TTL_MIN: z.coerce.number().int().positive().default(15),
  MAGIC_LINK_TTL_MIN: z.coerce.number().int().positive().default(15),
  OTP_TTL_MIN: z.coerce.number().int().positive().default(5),
  // Sync v2 (F9 ROLLOUT) — hard cut for legacy v1 sync clients. An ISO 8601
  // timestamp after which /api/sync/* rejects requests that do not send
  // `X-Sync-Version: 2` with HTTP 503 `sync_v1_deprecated`. The literal
  // 'never' (the default — kill switch ON) disables enforcement entirely, so
  // v1 clients keep working; this is also the instant rollback (15-RUNBOOK §3.1).
  // Set to deploy-time + 48h during the cutover. Validated as a string here;
  // `assertSyncV2` (server/http/with-auth.ts) parses it into a cutoff instant.
  SYNC_VERSION_CUTOFF: z.string().default('never'),
  // CSRF uses double-submit cookie (cookie value echoed in X-CSRF-Token header);
  // no server-side secret is required. CSRF_SECRET has been removed from the
  // schema — any existing .env entries are silently ignored by the app.

  COOKIE_DOMAIN: z.string().default('localhost'),
  COOKIE_SECURE: z
    .union([z.literal('true'), z.literal('false')])
    .default('false')
    .transform((v) => v === 'true'),

  // When true, trust `X-Forwarded-For` / `X-Real-IP` headers (set by an
  // upstream reverse proxy like NGINX). When false (the default), ignore
  // those headers — they can be set by any client and would let an attacker
  // bypass per-IP rate limits. Set to "true" in production where NGINX
  // strips client-supplied XFF and overwrites it with the real client IP.
  TRUST_PROXY: z
    .union([z.literal('true'), z.literal('false')])
    .default('false')
    .transform((v) => v === 'true'),

  LOG_LEVEL: z.enum(['trace', 'debug', 'info', 'warn', 'error']).default('info'),

  // WebAuthn (passkeys). RP_ID must match the cookie-bearing hostname; ORIGIN
  // is the full scheme+host the browser sees.
  WEBAUTHN_RP_ID: z.string().default('localhost'),
  WEBAUTHN_RP_NAME: z.string().default('Gallium'),
  WEBAUTHN_ORIGIN: z.string().url().default('http://localhost:3000'),

  // SMTP — used by the mailer for passkey-recovery magic-link emails (and
  // Tier 1 password reset). All optional in dev; if absent or wrong, send
  // attempts log a warning and return success (silent failure prevents
  // email enumeration). Required in prod.
  SMTP_HOST: z.string().optional(),
  SMTP_PORT: z.coerce.number().int().positive().default(587),
  SMTP_USER: z.string().optional(),
  SMTP_PASS: z.string().optional(),
  SMTP_FROM: z.string().default('Gallium <no-reply@gallium.local>'),

  NEXT_PUBLIC_APP_URL: z.string().url().default('http://localhost:3000'),

  // Geocoding — used by `geocoding.service.ts` to enrich address_book rows
  // with lat/lng. `nominatim` uses the public OpenStreetMap service (free, no
  // API key, 1 req/s rate cap per IP — we cache results in Redis). `stub`
  // returns deterministic coords from a hash of the input, intended for
  // tests and offline dev. Nominatim's usage policy requires a descriptive
  // User-Agent identifying the application — see
  // https://operations.osmfoundation.org/policies/nominatim/.
  GEOCODING_PROVIDER: z.enum(['nominatim', 'stub']).default('stub'),
  GEOCODING_USER_AGENT: z.string().default('Gallium/ga10 (contact: ops@gallium.local)'),
  // OpenAI — optional in dev. Used by AI-assisted features (import mapping, anonymizer).
  OPENAI_API_KEY: z.string().min(1).optional(),
  // Anthropic — optional. Used by Translation Manager AI features (generate,
  // suggest, validate, check-tone, etc.). When unset, AI endpoints return
  // HTTP 503 + { error: 'ai_not_configured' } so the UI shows a friendly
  // disabled state.
  ANTHROPIC_API_KEY: z.string().min(1).optional(),

  // SMS — used by the beneficiary-portal OTP flow. `stub` writes the OTP
  // body to the logger and returns success; `vonage` sends via Vonage SMS
  // (WhatsApp dropped 2026-05-09). Required in prod for the portal flow.
  SMS_PROVIDER: z.enum(['vonage', 'stub']).default('stub'),
  VONAGE_API_KEY: z.string().optional(),
  VONAGE_API_SECRET: z.string().optional(),
  VONAGE_FROM: z.string().default('Gallium'),

  // Shared secret for trusted worker→web internal calls (the report worker
  // resolves datasource data with a given userId). Must match the worker's value.
  INTERNAL_API_SECRET: z.string().optional(),

  // Form Builder v3a kill-switch. When "true", the renderer skips block
  // evaluation entirely (no calc, no dependencyRule, no DSL validation,
  // no format/mask) and falls back to the static Tier 1 schema. Use this
  // to mitigate a runtime regression without rolling back the migration.
  FORMS_DYNAMIC_DISABLED: z
    .union([z.literal('true'), z.literal('false')])
    .default('false')
    .transform((v) => v === 'true'),

  // REQ-9 / REQ-10: Cloudflare Turnstile keys. Site key is public (shipped to
  // the client wrapper); secret key is server-only. Both are optional in dev
  // — when secret is unset, `verifyTurnstile()` skips and returns ok.
  TURNSTILE_SITE_KEY: z.string().optional(),
  TURNSTILE_SECRET_KEY: z.string().optional(),

  // Queue producer toggles — set to "true" to enable AI background jobs.
  // All default to "false" (disabled). Restart the web server to apply.
  QUEUE_EMBED_BENEFICIARY_ENABLED: z
    .union([z.literal('true'), z.literal('false')])
    .default('false')
    .transform((v) => v === 'true'),
  QUEUE_EMBED_LIBRARY_ENABLED: z
    .union([z.literal('true'), z.literal('false')])
    .default('false')
    .transform((v) => v === 'true'),
  QUEUE_EMBED_DMS_CHUNK_ENABLED: z
    .union([z.literal('true'), z.literal('false')])
    .default('false')
    .transform((v) => v === 'true'),
  QUEUE_BUG_REPORT_AI_ENABLED: z
    .union([z.literal('true'), z.literal('false')])
    .default('false')
    .transform((v) => v === 'true'),
  QUEUE_FORM_ENGINE_ANALYZE_ENABLED: z
    .union([z.literal('true'), z.literal('false')])
    .default('false')
    .transform((v) => v === 'true'),
  QUEUE_FORM_ENGINE_TRANSLATE_ENABLED: z
    .union([z.literal('true'), z.literal('false')])
    .default('false')
    .transform((v) => v === 'true'),

  FORM_ENGINE_EXPORT_SYNC_THRESHOLD: z.coerce.number().default(500),

  FEATURE_LIBRARY_AI_PANEL: z
    .union([z.literal('true'), z.literal('false')])
    .default('true')
    .transform((v) => v === 'true'),

  FEATURE_LIBRARY_OFFLINE_ACCESS: z
    .union([z.literal('true'), z.literal('false')])
    .default('true')
    .transform((v) => v === 'true'),

  // Report output cache TTL (seconds). 0 disables the cache. (finding C-9 — the
  // var existed only in .env.example and was never read.)
  REPORT_CACHE_TTL: z.coerce.number().int().min(0).default(300),

  // AUTH-006: client-side idle logout. The dashboard counts inactivity and
  // shows a countdown warning before forcing a logout. Defaults to 15 min
  // idle + 60 s warning, matching a typical banking/SaaS baseline. Tighten
  // for kiosk/shared workstations, relax for kiosk/home.
  // Marked as public so the AppShell can read the values from the inlined
  // NEXT_PUBLIC_* bundle without a server round-trip.
  NEXT_PUBLIC_IDLE_TIMEOUT_MIN: z.coerce.number().int().positive().default(15),
  NEXT_PUBLIC_IDLE_WARNING_SEC: z.coerce.number().int().positive().default(60),
});

// `.env` files commonly contain `KEY=` with no value. That parses to the
// empty string `''`, NOT `undefined` — so a field like
// `OPENAI_API_KEY: z.string().min(1).optional()` fails `.min(1)` instead of
// being treated as absent. Strip empty/whitespace-only values so `.optional()`
// and `.default()` behave as intended.
function withoutEmptyValues(source: NodeJS.ProcessEnv): Record<string, string | undefined> {
  const out: Record<string, string | undefined> = {};
  for (const [k, v] of Object.entries(source)) {
    out[k] = typeof v === 'string' && v.trim() === '' ? undefined : v;
  }
  return out;
}

// Parsed lazily so Next.js build phase (which imports this module without
// runtime env vars) doesn't throw before any request is served.
let _cache: z.infer<typeof schema> | undefined;
function getEnv(): z.infer<typeof schema> {
  if (_cache) return _cache;
  const parsed = schema.parse(withoutEmptyValues(process.env));
  // Production-only invariants — skip during `next build` (NEXT_PHASE is set
  // to 'phase-production-build'; invariants run at first real request instead).
  const isBuildPhase = process.env.NEXT_PHASE === 'phase-production-build';
  if (parsed.NODE_ENV === 'production' && !isBuildPhase) {
    if (!parsed.SMTP_HOST) {
      throw new Error(
        'env: SMTP_HOST is required in production. Mailer swallows send errors ' +
          '(anti-enumeration), so without SMTP_HOST password-reset and ' +
          'passkey-recovery flows would appear to succeed without delivering email.',
      );
    }
    if (!parsed.COOKIE_SECURE) {
      throw new Error('env: COOKIE_SECURE must be "true" in production.');
    }
    if (!parsed.TRUST_PROXY) {
      throw new Error(
        'env: TRUST_PROXY must be "true" in production. Per-IP rate limits will ' +
          'collapse onto a single bucket. Set TRUST_PROXY=true if running behind ' +
          'NGINX or another reverse proxy that overrides X-Forwarded-For.',
      );
    }
  }

  // Deployment-safety warnings for non-development environments (e.g. staging,
  // test servers, CI preview deploys). These fire when NODE_ENV is not
  // 'development' but also not 'production' (where the hard checks above already
  // run). Non-breaking — visibility only.
  // EXCEPTION: console.warn is allowed here for the same reason as above.
  if (parsed.NODE_ENV !== 'development' && parsed.NODE_ENV !== 'production' && !isBuildPhase) {
    if (!parsed.COOKIE_SECURE) {
      // eslint-disable-next-line no-console
      console.warn(
        `[env] WARNING: COOKIE_SECURE is false in NODE_ENV="${parsed.NODE_ENV}". ` +
          'Auth cookies will be sent over plain HTTP — set COOKIE_SECURE=true if this ' +
          'environment is served over HTTPS.',
      );
    }
    if (!parsed.TRUST_PROXY) {
      // eslint-disable-next-line no-console
      console.warn(
        `[env] WARNING: TRUST_PROXY is false in NODE_ENV="${parsed.NODE_ENV}". ` +
          'Per-IP rate limiting will not work correctly behind a reverse proxy. ' +
          'Set TRUST_PROXY=true if running behind NGINX or a load balancer.',
      );
    }
  }
  _cache = parsed;
  return _cache;
}

export const env: z.infer<typeof schema> = new Proxy({} as z.infer<typeof schema>, {
  get: (_t, key) => getEnv()[key as keyof z.infer<typeof schema>],
});
export type Env = z.infer<typeof schema>;
