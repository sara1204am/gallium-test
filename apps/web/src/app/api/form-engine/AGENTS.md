# AGENTS.md — apps/web/src/app/api/form-engine

Ga10Forms authoring engine API: workbench forms, reusable components, catalogs, drafts, submission/resolution, AI authoring, files, and exports. Services live under `@/server/services/form-engine/*` (plus `form.service`).

**Guards.** Every route is wrapped in `withAuth` (JWT + session-freshness + CSRF for mutations; reads opt out with `{ csrf: false }`). On top of that, authoring routes call `enforceFe(claims.roles, 'read' | 'author' | 'publish')` from `_helpers/fe-auth.ts` (Casbin resource `form-engine`). AI routes (`ai/*`) call `gateFeAi` from `ai/_helpers/fe-ai-gate.ts` (= `enforceFe author` + the `ai.form-builder-nl` capability flag + per-user rate/budget limits). The runtime routes (`draft`, `resolve`, `submit`, `responses/[id]/amendments`) enforce form-scope Casbin **inside the service** instead of `enforceFe`; `submit` additionally runs a per-(user,form) rate limit + Turnstile verify before the service. `pdf` and `export-jobs/.../download` do their own `enforce`/ownership check inline.

## Workbench forms (`/api/form-engine/workbench-forms/*`)

| Method | Path | Service |
|---|---|---|
| GET, POST, DELETE | `workbench-forms` | `authoring.service` |
| GET, PUT, DELETE | `workbench-forms/[formId]` | `authoring.service` |
| POST | `workbench-forms/[formId]/approve` | `authoring.service` |
| GET | `workbench-forms/[formId]/data-source` | inline (`form_definition` + `form_pivot_meta`) |
| POST | `workbench-forms/[formId]/undo` | `authoring.service` |
| POST | `workbench-forms/[formId]/redo` | `authoring.service` |
| GET | `workbench-forms/[formId]/undo-status` | `authoring.service` |
| GET, POST | `workbench-forms/[formId]/versions` | `authoring.service` |
| POST | `workbench-forms/[formId]/versions/[version]/restore` | `authoring.service` |
| GET | `workbench-forms/[formId]/responses` | `form.service` |
| POST | `workbench-forms/[formId]/responses/export` | `export.service` |
| GET, POST | `workbench-forms/[formId]/profile-configs` | POST → `profile-config.service`; GET inline (`form_profile_config`) |
| PUT, DELETE | `workbench-forms/[formId]/profile-configs/[cfgId]` | inline (`form_profile_config` + `enforce form-engine:profile-config/admin`) |

## Authoring (components, catalogs, services, project, templates)

| Method | Path | Service |
|---|---|---|
| GET, POST | `components` | `authoring.service` |
| GET, PUT, DELETE | `components/[componentId]` | `authoring.service` |
| POST | `components/[componentId]/general-info-form/sync` | `authoring.service` |
| GET, POST | `catalogs` | `authoring.service` |
| GET, PUT, DELETE | `catalogs/[catalogId]` | `authoring.service` |
| POST | `catalogs/dedup-exact` | `authoring.service` |
| POST | `catalogs/promote-inline-lists` | `authoring.service` |
| GET, POST | `services` | `authoring.service` |
| GET, PUT, DELETE | `services/[serviceId]` | `authoring.service` |
| GET, PUT | `services/[serviceId]/forms` | `authoring.service` |
| GET | `project` | `authoring.service` |
| GET, POST | `templates` | `templates.service`, `authoring.service` |

## Draft / submit / resolve / amend

| Method | Path | Service |
|---|---|---|
| GET, PATCH | `draft/[formId]` | `draft.service` |
| GET | `resolve/[formId]` | `resolver.service` |
| POST | `submit` | `submit.service`, `turnstile` |
| GET, POST | `responses/[responseId]/amendments` | `amend.service` |
| GET | `analytics/[formId]` | `analytics.service` |

## Files

| Method | Path | Service |
|---|---|---|
| POST | `files` | `authoring.service`, `ingest.service`, `storage` (MinIO) |
| GET, DELETE | `files/[fileId]` | `storage` (presign / delete) |
| GET | `files/[fileId]/meta` | `authoring.service`, `storage` |

## Publish / package / export

| Method | Path | Service |
|---|---|---|
| POST | `publish` | `authoring.service`, `publish.service` |
| GET | `package` | `authoring.service`, `publish.service` |
| GET | `export-dev-kit/[workbenchFormId]` | inline (prisma + `fflate` ZIP) |
| GET | `export-jobs/[jobId]/download` | inline (`form_export_job` + S3 presign; owner-only) |
| GET | `pdf/[responseId]` | inline (prisma + `@react-pdf/renderer`; `?format=json` for raw payload) |

## AI authoring (`/api/form-engine/ai/*`)

All `POST`. Backed by `ai.service` (and `ingest.service` for analyze/translate).

| Path | Service |
|---|---|
| `analyze` | `ingest.service` |
| `translate` | `ingest.service` |
| `generate-schema` | `ai.service` |
| `suggest-fields` | `ai.service` |
| `improve-field` | `ai.service` |
| `generate-expression` | `ai.service` |
| `generate-constraint-message` | `ai.service` |
| `translate-text` | `ai.service` |
| `catalog-review` | `ai.service` |
