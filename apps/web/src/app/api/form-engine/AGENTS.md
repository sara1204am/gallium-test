# AGENTS.md — apps/web/src/app/api/form-engine

Ga10Forms authoring engine API: workbench forms, reusable components, catalogs, drafts, submission/resolution, AI authoring, files, and exports. Every route is `withAuth`. Services live under `@/server/services/form-engine/*` (plus `form.service`).

## Workbench forms (`/api/form-engine/workbench-forms/*`)

| Method | Path | Service |
|---|---|---|
| GET, POST, DELETE | `workbench-forms` | `authoring.service` |
| GET, PUT, DELETE | `workbench-forms/[formId]` | `authoring.service` |
| POST | `workbench-forms/[formId]/approve` | `authoring.service` |
| GET | `workbench-forms/[formId]/data-source` | — |
| POST | `workbench-forms/[formId]/undo` | `authoring.service` |
| POST | `workbench-forms/[formId]/redo` | `authoring.service` |
| GET | `workbench-forms/[formId]/undo-status` | `authoring.service` |
| GET, POST | `workbench-forms/[formId]/versions` | `authoring.service` |
| POST | `workbench-forms/[formId]/versions/[version]/restore` | `authoring.service` |
| GET | `workbench-forms/[formId]/responses` | `form.service` |
| POST | `workbench-forms/[formId]/responses/export` | `export.service` |
| GET, POST | `workbench-forms/[formId]/profile-configs` | `profile-config.service` |
| PUT, DELETE | `workbench-forms/[formId]/profile-configs/[cfgId]` | `profile-config.service` |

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
| POST | `files` | `authoring.service`, `ingest.service` |
| GET, DELETE | `files/[fileId]` | — |
| GET | `files/[fileId]/meta` | `authoring.service` |

## Publish / package / export

| Method | Path | Service |
|---|---|---|
| POST | `publish` | `authoring.service`, `publish.service` |
| GET | `package` | `authoring.service`, `publish.service` |
| GET | `export-dev-kit/[workbenchFormId]` | — |
| GET | `export-jobs/[jobId]/download` | — |
| GET | `pdf/[responseId]` | — |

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
