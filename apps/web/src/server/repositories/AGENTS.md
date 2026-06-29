# AGENTS.md — apps/web/src/server/repositories (INDEX)

**SERVER-ONLY** — never imported from a `'use client'` file.

> Prisma data-access layer (~60 `*.repository.ts`). **One file per Prisma
> model.** Functions take a `PrismaClient` (or `Tx`) as the first arg, return
> Prisma rows, and encapsulate the `include`/`where`/`orderBy` patterns —
> row→DTO mapping happens in the calling **service**, not here. Grouped index,
> not a per-file catalogue.

## Groups

- **Auth & users** — `user.repository.ts`, `admin-user.repository.ts`,
  `passkey.repository.ts`, `recovery.repository.ts`,
  `refresh-token.repository.ts`, `password-reset.repository.ts`,
  `invitation.repository.ts`, `user-configuration.repository.ts`,
  `user-ai-settings.repository.ts`.
- **Beneficiaries** — `beneficiary.repository.ts`,
  `beneficiary-note.repository.ts`, `beneficiary-contact.repository.ts`.
- **Casework / outcomes (Casper)** — `case-analytics.repository.ts`,
  `outcome.repository.ts`, `outcome-analytics.repository.ts`,
  `session.repository.ts`, `pathway.repository.ts`, `service.repository.ts`,
  `center.repository.ts`, `center-enrollment.repository.ts`,
  `enrollment-note.repository.ts`, `engagement.repository.ts`.
- **Forms & catalogs** — `form.repository.ts`, `form-response.repository.ts`,
  `catalog.repository.ts`, `consent.repository.ts`. The rebuilt Form Engine has
  its **own subdir with its own AGENTS.md** → `form-engine/` (`fe_*` authoring
  models). Translation Manager repos → `translations/` subdir
  (`keys/values/languages/versions/history/settings/notifications.repo.ts`).
- **Offices & alerts** — `office.repository.ts`,
  `office-ai-settings.repository.ts`, `alert.repository.ts`,
  `notification.repository.ts`, `push-subscription.repository.ts`,
  `org-link.repository.ts`.
- **Documents / library / DMS** — `dms.repository.ts`,
  `dms-chunk.repository.ts`, `library.repository.ts`,
  `library-chunk.repository.ts`, `address-book.repository.ts`,
  `search-index.repository.ts`.
- **DataBrowser & dashboards** — `browser-preset.repository.ts`,
  `system-browser-view.repository.ts`, `dashboard.repository.ts`.
- **AI** — `ai-capability.repository.ts`.
- **Portal** — `person-account.repository.ts` (covers all three portal tables),
  `portal-auth.repository.ts`, and per-area `portal-{assistant,calendar,
  certificates,documents,forms,help,library,notifications}.repository.ts`.
- **Sync** — `sync.repository.ts` (`sync_op_log` / `entity_version_log` /
  `sync_conflict` + per-entity pull cursor), `sync-telemetry.repository.ts`.
- **Anonymizer** — `anonymizer.repository.ts`,
  `anonymizer-preset.repository.ts`.
- **Platform / ops** — `system-setting.repository.ts`,
  `system-log.repository.ts`, `monitoring-log.repository.ts`,
  `bug-report.repository.ts`.

## Conventions

- First arg is `PrismaClient | Prisma.TransactionClient` so callers can compose
  inside a `$transaction`.
- Return Prisma types; never throw `HttpError` here (that's the service's job).
- Raw SQL only via `Prisma.sql`…`` tagged templates — never string-concat.
- `*.repository.test.ts` next to each unit (Vitest, seeded/mocked Prisma).

## Read first

- `.claude/rules/prisma.md`, `.claude/rules/server-layer.md`
