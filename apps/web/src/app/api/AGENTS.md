# AGENTS.md — apps/web/src/app/api

REST API surface for the platform. Every endpoint is a Next.js App Router **Route Handler** (`route.ts`) exporting one function per HTTP method (`GET`, `POST`, `PUT`, `PATCH`, `DELETE`).

## Route Handler convention

- **Auth guard** — wrap the handler with `withAuth` (staff/admin sessions) or `withPortalAuth` (beneficiary portal), both from `@/server/http`. Public routes (login, signup, password reset, health, docs) use no wrapper and run their own guard.
- **Rate limiting** — `consumeRateLimit` from `@/server/http/rate-limit` (Redis sliding window) for generic abuse-prone routes; the named `RateLimiterRedis` instances in `@/server/auth/rate-limit.ts` for auth/AI flows.
- **Validation** — parse input with Zod. Shared schemas live in `@/server/http/schemas/` or `@ga10/shared`.
- **Business logic** — call a service in `@/server/services/*`. Route handlers must not query Prisma directly.
- **Responses** — use `json` / `error` from `@/server/http/response`; throw `HttpError` / `ValidationError` from `@/server/http/errors`.

## Endpoint directories

| Directory | Purpose |
|---|---|
| `activity-events/` | Activity-event ingestion / listing (Casper activity tracking) |
| `address-book/` | Contacts CRUD, relationships, import/export, merge, dedup, vCard/QR, comms (email/SMS) |
| `analytics/` | Dashboard analytics aggregates (cases/risk/outcomes per office/status/pathway, monthly stats, recent team activity) |
| `admin/` | Admin console APIs: users, offices, roles, consent, import, anonymizer, alerts, bug-reports, marketplace, schema-studio, system-settings, retention, queues |
| `ai/` | Generic AI capabilities (suggest, translate, explain, agent, anomaly, voice-fill, DataBrowser AI, office/catalog AI) — see local `AGENTS.md` |
| `auth/` | Staff + portal authentication: login, signup, refresh, password reset, passkeys, magic-link/OTP — see local `AGENTS.md` |
| `beneficiaries/` | Beneficiary CRUD, notes, forms/assignments, history, alerts, restore, bulk ops |
| `browser-presets/` | Saved DataBrowser column/filter presets for the current user |
| `bug-reports/` | End-user bug-report submission and recent-report listing |
| `catalogs/` | Catalog (lookup list) CRUD, items, tree reorder, clone, import/export, dependency/overlap checks |
| `dashboards/` | Dashboard CRUD, widget data, AI widget generation, reorder, duplicate |
| `dms/` | Document Management System: upload/confirm, download, versions, parse, restore, bulk — see local `AGENTS.md` |
| `docs/` | Static Swagger UI HTML page for the OpenAPI spec |
| `form-engine/` | Ga10Forms authoring engine: workbench forms, components, catalogs, draft/submit/resolve, AI authoring, exports — see local `AGENTS.md` |
| `forms/` | Public form definitions list and public form fetch by token |
| `health/` | Unauthenticated liveness/readiness probe (`GET` + `HEAD`) |
| `i18n/` | Runtime translation message bundle delivery |
| `inbox/` | Staff inbox items list + per-item read/actions |
| `library/` | Resource library: items, versions, attachments, favorites, publish/archive, multipart upload, quick-links |
| `log/` | Client-side tracking-event ingestion (`client-events`, sendBeacon-friendly) |
| `notifications/` | In-app notification list, mark-read, read-all |
| `portal/` | Beneficiary Portal v2 — full inventory in its own detailed `AGENTS.md` |
| `push/` | Web Push subscription management + VAPID public key |
| `reports/` | Report templates (v2), canvas designer, datasource wizard, render/preview, PDF/export jobs, subscriptions, broadcasting, marketplace |
| `search/` | Semantic/global search (AI-rate-limited) |
| `staff/` | Staff lookups (e.g. assignable workers) |
| `sync/` | Offline Sync v2 push/pull + conflict resolution — see local `AGENTS.md` |
| `system/` | Public system config: branding, login config, theme |
| `system-browser-views/` | System-defined DataBrowser view resolution |
| `telemetry/` | Client sync-telemetry event ingestion (`sync`) |
| `theme/` | Public theme settings delivery |
| `translations/` | Translation Manager: keys, languages, versions, history, import/export, AI sync — see local `AGENTS.md` |
| `upload/` | Presigned object-storage upload targets for the Sync v2 upload queue |
| `user/` | Current-user self-service: profile, photo, preferences, consent accept, welcome, own bug-reports |
| `version/` | Public platform-version endpoint (`version.txt`) |

`portal/` has its own detailed `AGENTS.md`. Six non-trivial groups (`ai/`, `auth/`, `sync/`, `translations/`, `dms/`, `form-engine/`) carry a local `AGENTS.md` documenting their route inventory.

## Adding a new endpoint

1. Create `src/app/api/<path>/route.ts` (use the `add-api-endpoint` skill).
2. Wrap with `withAuth` / `withPortalAuth`, or write a public guard.
3. Validate input with Zod.
4. Delegate to a service in `@/server/services/*`.
5. Add a rate limiter if abuse-prone.
6. If the group has a local `AGENTS.md`, add the route to its inventory.
