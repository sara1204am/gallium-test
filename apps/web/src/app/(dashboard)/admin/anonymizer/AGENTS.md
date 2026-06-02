# Anonymizer module

Admin tool to permanently redact PII from entity records with `[REDACTED]`.
Destructive + irreversible; **super_admin** to execute, **admin/super_admin** to read the audit log.
Refactored 2026-06-02 from the `tmp/anonymizer/` prototype. See
`docs/superpowers/specs/2026-06-02-anonymizer-refactor-design.md`.

## Layout

```
page.tsx                RSC shell → <AnonymizerClient/>; imports anonymizer.css
loading.tsx error.tsx   route-level skeleton + error boundary
anonymizer-client.tsx   individual-flow orchestrator (state, queries, grace, job)
bulk/page.tsx           RSC shell → <BulkClient/>
bulk/bulk-client.tsx    bulk-flow orchestrator (selection, field dialog, batch)
anonymizer.css          all styles, scoped under `.az` (accent = global --color-primary)
hooks/useGrace.ts       5s cancellable/pausable countdown (tab-hidden pauses)
hooks/useAnonymizerJob.ts  job progress: WS job:progress/done/failed + local ticker + poll fallback
components/             presentational units (one per file, `.az`-scoped classes):
  StatusBadge WizardHeader TemplateChips StatsDashboard EntitySearch Step1Entity
  Step2Fields GraceBanner ProgressPanel AuditLog format.ts
```

## Backend

- API: `app/api/admin/anonymizer/{route(GET logs+POST job),stats,fields,detect,search,bulk(GET list+POST)}`.
- Layering (Controller→Service→Repository): `server/http/schemas/anonymizer.ts`,
  `server/services/anonymizer.service.ts`, `server/repositories/anonymizer.repository.ts`.
- Queue `server/queues/anonymizer.queue.ts` (job data carries selected `fields`).
- Worker `apps/worker/src/jobs/anonymizer.job.ts`: multi-entity (beneficiary/user/office),
  redacts the selected fields, persists `PENDING→DETECTING→REDACTING→DONE/FAILED`,
  emits WS `job:progress`/`job:done`/`job:failed` on `user:<requestedBy>`.

## Single source of truth

`@ga10/shared/types/anonymizer` — entity types, **real** Prisma field registry
(`ANONYMIZER_FIELDS`, with per-field `pii` + `redact: 'string'|'null'` strategy),
templates, statuses, and `buildRedactionUpdate()`. Used by BOTH web (fields/detect)
and worker (redaction) so they never diverge. CSRF read helper consolidated in
`src/lib/csrf.ts` (shared with retention/import).

## Key decisions

- Status column stays free-text `VarChar(20)` — new stages need NO migration.
- Grace is **client-side**: no POST until the 5s countdown ends (cancel = never enqueued).
- AI detect sends field **names only**; logged to `ai_prompt_log` (feature `anonymizer.detect_pii`).
- Bulk lives on its OWN page; the `/beneficiaries` page is untouched.
- Field preview masks `password`; dates render as `YYYY-MM-DD`; values truncated to 30 chars.

## Conventions

- All strings via `useTranslations('adminPages.anonymizer')`; add keys to `messages/en.json`
  then `pnpm i18n:sync`. Return type `React.JSX.Element` (bare `JSX` namespace unavailable).
- Gate: `pnpm --filter @ga10/web typecheck` must stay 0.
- E2E `e2e/anonymizer.spec.ts` — worker-free flows always run; the `@worker` happy-path
  needs Redis + the worker (and `E2E_BASE_URL=http://localhost:3650`).
