# AGENTS.md — apps/web/src/app/api/translations

Translation Manager admin API: translation keys, languages, version history, import/export, settings, and AI-assisted translation/tone. Every route is `withAuth`. Services live under `@/server/services/translations/*`.

## Keys

| Method | Path | Service |
|---|---|---|
| GET, POST | `keys` | `keys.service` |
| GET, PUT, DELETE | `keys/[id]` | `keys.service` |
| POST | `keys/bulk-delete` | `keys.service` |
| GET | `keys/check-unique` | `keys.service` |

## Languages

| Method | Path | Service |
|---|---|---|
| GET, POST | `languages` | `languages.service` |
| GET, PATCH, DELETE | `languages/[id]` | `languages.service` |

## Versions

| Method | Path | Service |
|---|---|---|
| GET | `versions` | `versions.service` |
| GET | `versions/[id]` | `versions.service` |
| GET | `versions/diff` | `versions.service` |
| POST | `versions/publish` | `versions.service` |
| POST | `versions/[id]/restore` | `versions.service` |
| POST | `versions/[id]/retry-sync` | `versions.service` |
| GET | `published-version` | `versions.service` |

> `published-version` is the only route with no role gate (any authenticated user); every other route is `withAuth` + `roles: ['admin','developer']`. Dashboard clients poll it to detect a new publish and prompt a reload.

## History

| Method | Path | Service |
|---|---|---|
| GET | `history` | `history.service` |
| POST | `history/[id]/revert` | `history.service` |

## Import / export / docs

| Method | Path | Service |
|---|---|---|
| GET | `export` | `export.service` |
| POST | `import` | `import.service` |
| POST | `import/confirm` | `import.service` |
| GET | `docs` | `docs.service` |

## Settings & sync

| Method | Path | Service |
|---|---|---|
| GET, PATCH | `settings` | `settings.service` |
| POST | `settings/rerun-bootstrap` | `bootstrap.service` |
| POST | `sync` | `sync.service` |

## AI (`/api/translations/ai/*`)

| Method | Path | Service |
|---|---|---|
| GET | `config` | `ai/ai-client` |
| POST | `sync` | `ai/capabilities` |
| GET, POST | `batches/[id]` | `ai/bulk-review-store` |
| GET | `check-tone/[lang]` | `ai/bulk-review-store` |
| POST | `jobs` | (job queue) |
| GET | `jobs/[jobId]` | (job queue) |
