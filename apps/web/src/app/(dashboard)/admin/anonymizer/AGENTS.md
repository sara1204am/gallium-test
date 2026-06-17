# Anonymizer module

Admin tool to permanently redact PII from entity records with `[REDACTED]`.
Destructive + irreversible; **super_admin** to execute, **admin/super_admin** to read the audit log.
Refactored 2026-06-02 from the `tmp/anonymizer/` prototype. See
`docs/superpowers/specs/2026-06-02-anonymizer-refactor-design.md`.

## Layout

```
page.tsx                RSC shell → <AnonymizerClient/>; imports anonymizer.css
loading.tsx error.tsx   route-level skeleton + error boundary
anonymizer-client.tsx   individual-flow orchestrator (state, queries, grace, job).
                        Run gated client-side on super_admin (useSession) like the bulk flow.
bulk/page.tsx           RSC shell → <BulkClient/>
bulk/bulk-client.tsx    bulk-flow orchestrator — MULTI-TABLE: tab per entity type
                        (beneficiary/user/office), per-table row selection + field dialog;
                        run enqueues sequentially per configured table, tolerant to per-table failure.
                        Run is gated client-side on super_admin (useSession): non-super_admin
                        sees a read-only notice + disabled run button (server still enforces).
anonymizer.css          all styles, scoped under `.az` (accent = global --color-primary)
hooks/useGrace.ts       5s cancellable/pausable countdown (tab-hidden pauses)
hooks/useAnonymizerJob.ts  job progress: WS job:progress/done/failed + local ticker + poll fallback
hooks/useBulkTablesState.ts  per-table {selectedRows,fieldSel,fieldRules} for the bulk flow +
                        derived selectors (eligibleIds/pendingCount/builtRules/isConfigured)
components/             presentational units (one per file, `.az`-scoped classes):
  StatusBadge WizardHeader FieldRuleSelector PresetsModal StatsDashboard EntitySearch Step1Entity
  Step2Fields GraceBanner ProgressPanel AuditLog format.ts
```

## Backend

- API: `app/api/admin/anonymizer/{route(GET logs+POST job),stats,fields,detect,search,bulk(GET list by ?entityType+POST)}`.
  Bulk GET lists candidates for the given `entityType` (beneficiary/user/office), capped at 50 to match the POST's `entityIds` max.
- API: `app/api/admin/anonymizer/presets/{route(GET system+custom,POST create, ?preview=1&rule=…),[id](GET, PATCH, DELETE)}`.
- Layering (Controller→Service→Repository): `server/http/schemas/anonymizer.ts` + `server/http/schemas/anonymizer-preset.ts`,
  `server/services/anonymizer.service.ts` + `server/services/anonymizer-preset.service.ts`,
  `server/repositories/anonymizer.repository.ts` + `server/repositories/anonymizer-preset.repository.ts`.
- Queue `server/queues/anonymizer.queue.ts` (job data carries `fieldRules: AnonymizerFieldRule[]` + `customPresetNames: Record<string,string>`).
- Worker `apps/worker/src/jobs/anonymizer.job.ts`: multi-entity (beneficiary/user/office),
  resolves each selected field via faker (system preset, custom preset from DB, or `ANONYMIZER_DEFAULT_BY_TYPE[dataType]`),
  redacts the selected fields, persists `PENDING→DETECTING→REDACTING→DONE/FAILED`,
  emits WS `job:progress`/`job:done`/`job:failed` on `user:<requestedBy>`.

## Presets

Presets are **faker rules**, not field-name lists. Each preset is a `@faker-js/faker` function path
(e.g. `person.fullName`, `random.uuid`). Per-field assignment is sent in the job payload, never stored.
- 10 system presets (read-only): random.numeric, random.uuid, random.word, person.firstName,
  person.lastName, person.fullName, internet.email, internet.url, date.past, date.birthdate.
- Customs: tenant-global (no `userId` scoping); `createdBy` is for audit only.
- Per-data-type default redaction: string→`[ANONYMIZED]`, number→`0`, boolean→`false`,
  date→`1970-01-01`, email→`anonymized@example.com`, uuid→`00000000-0000-0000-0000-000000000000`.
- `redact: 'null'` columns always get `null` even if a preset produced a value.
- 1+1 client-side validation: at submit, `GET /preview?rule=…` per used custom; 404 → revert to `none` + toast.
- Live preview server-side (web server + worker import `@faker-js/faker`; client bundle is NOT bloated).
- Presets button in page-head of `/admin/anonymizer` (left of "Bulk anonymization" link) opens `PresetsModal`,
  which is also the manager (no separate route).

## Single source of truth

`@ga10/shared/types/anonymizer` — entity types, **real** Prisma field registry
(`ANONYMIZER_FIELDS`, with per-field `pii` + `redact: 'string'|'null'` strategy + `dataType`),
system preset registry (`ANONYMIZER_SYSTEM_PRESETS`), default redaction map (`ANONYMIZER_DEFAULT_BY_TYPE`),
preset types (`AnonymizerFieldRule`, `AnonymizerPreset`, `AnonymizerSystemPreset`), faker rule regex
(`FAKER_RULE_REGEX`), and the faker walker (`anonymizer-faker.ts`: `resolveFakerValue` + `coerceFakerValue`).
Used by BOTH web (fields/detect, preset preview) and worker (redaction) so they never diverge.
CSRF read helper consolidated in `src/lib/csrf.ts` (shared with retention/import).

## Key decisions

- Status column stays free-text `VarChar(20)` — new stages need NO migration.
- Grace is **client-side**: no POST until the 5s countdown ends (cancel = never enqueued).
- AI detect sends field **names only**; logged to `ai_prompt_log` (feature `anonymizer.detect_pii`).
- Bulk lives on its OWN page; the `/beneficiaries` page is untouched.
- Field preview masks `password`; dates render as `YYYY-MM-DD`; values truncated to 30 chars.

## Conventions

- All strings via `useTranslations('adminPages.anonymizer')`; add keys to `messages/en.json`
  then `pnpm i18n:sync`. Return type `React.JSX.Element` (bare `JSX` namespace unavailable).
- Modals use the canonical `AppDialog` (`@/components/ui/AppDialog`): `PresetsModal` and the bulk
  field dialog (`bulk/bulk-client.tsx`) render inside it. The destructive run/grace confirmations
  still use the imperative PrimeReact `confirmDialog()` (`anonymizer-client.tsx`, `bulk-client.tsx`).
- Gate: `pnpm --filter @ga10/web typecheck` must stay 0.
- E2E `e2e/anonymizer.spec.ts` — worker-free flows always run; the `@worker` happy-path
  needs Redis + the worker (and `E2E_BASE_URL=http://localhost:3650`).
