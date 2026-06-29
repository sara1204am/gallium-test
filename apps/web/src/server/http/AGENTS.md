# AGENTS.md — apps/web/src/server/http

**SERVER-ONLY** — never imported from a `'use client'` file. Next.js App Router only.

> The Route-Handler boundary: request-context DI, auth wrappers, typed errors,
> uniform responses, rate limiting, and the Zod input schemas. Route handlers in
> `app/api/**/route.ts` import from here; they never touch Prisma directly.

## Critical files

- `with-auth.ts` — `withAuth(handler, { csrf?, roles? })` for staff routes.
  Composes IP extraction → JWT verify (`requireAuth`) → jti-revocation check →
  freshness check (`passwordChangedAt` vs token `iat`) → CSRF on mutations →
  role check → error→response mapping. Also re-exports `assertSyncV2` /
  `resolveSyncCutoffMs` from `sync-version.ts`.
- `with-portal-auth.ts` — portal counterpart: verifies the `portal` audience
  token, the `beneficiary` status/lockout/`sessionVersion` watermark, portal
  CSRF, and the optional OTP-verified gate.
- `context.ts` — `buildContext()` builds the per-request `RequestContext`
  (`prisma`, `prismaReplica`, `redis`, `qc`, `logger`, `user`); `extractIp()`
  honours `X-Forwarded-For` only when `TRUST_PROXY=true`.
- `errors.ts` — `HttpError` + subclasses (`BadRequest`, `Validation`,
  `Unauthorized`, `Forbidden`, `NotFound`, `Conflict`, `RateLimit`,
  `TooManyRequests`, `NotImplemented`). Services throw these; the wrappers map
  them to HTTP.
- `response.ts` — `json(data, status)`, `error(status, code, …)`,
  `fromHttpError(e)`. Details only leak outside production.
- `rate-limit.ts` — `consumeRateLimit(redis, opts, key)` (rate-limiter-flexible,
  Redis-backed with an in-process insurance limiter; throws
  `TooManyRequestsError` on exhaustion). This is the generic limiter — login
  limiters live in `../auth/rate-limit.ts`.
- `sync-version.ts` — Sync v2 rollout gate (`assertSyncV2`, env-only, isolated
  so it stays unit-testable).
- `audit.ts` — `writeAudit(ctx, entry)` audit-log writer.
- `list-handler.ts` — `withListHandler(querySchema, listService)`: thin wrapper
  that parses the list query then delegates to a list service (keyset/filter
  lists). See `_list/` in repositories + the Entity List Toolkit.
- `schemas/` — one Zod module per domain (`auth.ts`, `beneficiary.ts`,
  `office.ts`, `report.ts`, `sync.ts`, …; ~50 files). All use `.strict()`;
  each exports `*Schema` + inferred input types. Route handlers import these to
  validate body/query/params.

## Pattern

Route handler = thin: `withAuth` → parse with a `schemas/*` Zod schema → call a
service with `ctx` → `json()`. No business logic, no Prisma here.

## Read first

- `.claude/rules/server-layer.md`, `.claude/rules/security.md`
