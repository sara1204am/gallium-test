# AGENTS.md — apps/web/src/server

**SERVER-ONLY** — never imported from a `'use client'` file. Next.js + Node.js only.

## Layout

- `prisma.ts` — Prisma client singleton.
- `redis.ts` — Redis client + connection options for BullMQ.
- `env.ts` — Zod-validated env.
- `logger.ts` — pino instance.
- `auth/` — JWT, ACL (Casbin), CSRF. Staff and portal (`portal-jwt.ts`, `portal-cookies.ts`) sign with the same `JWT_SECRET` but different `aud` (`staff` vs `portal`); that audience claim is the cross-token guard enforced at the edge middleware + `withAuth`/`withPortalAuth`.
- `http/` — Helpers: `withAuth`, `withPortalAuth`, `consumeRateLimit` (from `rate-limit.ts`), `response.ts`, `errors.ts`, Zod schemas.
- `services/` — Business logic, one per domain. Portal-specific reads live in `portal.service.ts`; `person-account.service.ts` owns the magic-link + OTP flow. DataBrowser AI: `ai-databrowser.service.ts` (LLM-backed NL filter, smart columns, summary, sort) + `databrowser-stats.service.ts` (raw-SQL quality % and >3σ anomaly markers; column whitelist enforced). SyncEngine v3: `sync.service.ts` (idempotency + per-field 3-way merge; entity-type registry gates which models are syncable — currently `beneficiary` only). Forge: `forge/{extract,generate,apply,pr,orchestrator}.ts` — 4-stage AI codegen pipeline (always Draft, never auto-merge). Import v2: `data-import-{parser,validator,mapper,executor,template,history,diff,ai-quality,ai-error-explainer,ai-helper}.service.ts` + `data-import-registry.service.ts` + `data-import-autodiscovery.service.ts` + `data-import-shared.ts` — unified engine behind `/admin/import`; the AI services must honor the per-batch `optOutPii` flag at prompt-construction time.
- `repositories/` — Prisma access, one per model. `person-account.repository.ts` covers all three portal tables. `sync.repository.ts` covers `sync_op_log` / `entity_version_log` / `sync_conflict` plus the per-entity pull-cursor query.
- `mailer/` — nodemailer wrapper.
- `services/sms.service.ts` — Vonage SMS (WhatsApp dropped 2026-05-09). `SMS_PROVIDER=stub` in dev writes the body to the logger.
- `storage/` — `Storage` adapter (S3 / Local).
- `ai/` — LLM client (OpenAI/Anthropic), prompt builders.
- `queues/` — BullMQ producers (consumers live in `apps/worker`).
- `integrations/` — external service adapters (geocoding, helpdesk, etc.).
- `templates/` — Email templates (Handlebars).

## Conventions

- Functions take `RequestContext` (or `PrismaClient`) explicitly. No global state beyond singletons (prisma, redis, logger).
- Throw typed errors (`HttpError` subclasses). The `withAuth` wrapper maps them to HTTP responses.
- Never log secrets; pino is configured to redact common keys.

## Read first

- `.claude/rules/server-layer.md`
- `.claude/rules/auth-acl.md`
- `.claude/rules/security.md`
- `.claude/rules/prisma.md`
