# AGENTS.md — apps/web/src/server/services (INDEX)

**SERVER-ONLY** — never imported from a `'use client'` file.

> Business-logic layer (~135 `*.service.ts`). One module per domain. Services
> receive the request `ctx` (or a `PrismaClient`), call repositories, throw
> typed `HttpError`s, and return DTOs. They have **no HTTP knowledge** and route
> handlers never skip them to hit Prisma. This is a grouped index, not a
> per-file catalogue — open the file for specifics.

## Groups

- **Auth & accounts** — `auth.service.ts` (+ `auth.service.helpers.ts`),
  `auth-refresh.service.ts`, `account-lockout.service.ts`,
  `password-reset.service.ts`, `passkey.service.ts`,
  `passkey-recovery.service.ts`, `invite.service.ts`, `admin-user.service.ts`,
  `user-profile.service.ts`, `session.service.ts`, `reauth.service.ts`.
- **Beneficiaries** — `beneficiary.service.ts`, `beneficiary-note.service.ts`,
  `beneficiary-history.service.ts`, `beneficiary-alert.service.ts`,
  `beneficiary-form.service.ts`, `beneficiary-form-response.service.ts`,
  `beneficiary-case.service.ts`, `beneficiary-status.service.ts`,
  `beneficiary-contact.service.ts`, `beneficiary-search.service.ts`,
  `beneficiary-access.ts`, `case-code.ts`.
- **Case management (Casper domain)** — `center.service.ts`,
  `center-enrollment.service.ts`, `center-catalog.service.ts`,
  `activity.service.ts`, `activity-event.service.ts`, `pathway.service.ts`,
  `service.service.ts`, `engagement.service.ts`, `enrollment-note.service.ts`,
  `outcome.service.ts`, `outcome-extraction.service.ts`,
  `org-link.service.ts`, `org-picker.service.ts`, `donation.service.ts`,
  `donation-item.service.ts`, `required-doc.service.ts`, `doc-type.service.ts`,
  `assignable-workers.service.ts`, `analytics.service.ts`, `inbox.service.ts`.
- **Forms & catalogs** — `form.service.ts`, `standalone-forms.service.ts`,
  `catalog.service.ts` (+ `catalog-ai/-import/-export`), `consent.service.ts`
  (+ `consent-ai.service.ts`), `schema-studio.service.ts`. The rebuilt Form
  Engine has its own subdir → `form-engine/` (see its AGENTS.md).
- **Offices & alerts** — `office.service.ts`, `office-ai.service.ts`,
  `alert.service.ts`, `notification.service.ts`, `push.service.ts`.
- **DataBrowser & dashboards** — `ai-databrowser.service.ts`,
  `databrowser-stats.service.ts`, `browser-preset.service.ts`,
  `browser-column-permissions.ts`, `system-browser-view.service.ts`,
  `dashboard.service.ts`, `widget-data.service.ts`.
- **Documents / library / DMS** — `dms.service.ts`,
  `dms-attachment.service.ts`, `library.service.ts`, `library-ask.service.ts`,
  `upload.service.ts`, `link-metadata.ts`, `address-book.service.ts`.
- **Data import (v2)** — `data-import-{parser,validator,mapper,executor,
  template,history,diff,registry,autodiscovery}.service.ts` +
  `data-import-ai-{quality,error-explainer,helper}.service.ts` +
  `data-import-shared.ts`. AI services honour the per-batch `optOutPii` flag.
- **AI surfaces** — `ai.service.ts`, `ai-agent.service.ts`,
  `ai-insights.service.ts`, `ai-anomaly.service.ts`,
  `ai-ask-document.service.ts`, `ai-contextual-help.service.ts`,
  `ai-voice-fill.service.ts`. Subdirs: `forge/`
  (4-stage AI codegen → always Draft), `translations/` (Translation Manager),
  `notifications/`, `form-engine/` (forms engine business logic), `_list/`
  (shared Entity-List-Toolkit helpers).
- **Reports** — `report-template.service.ts`, `report-generate.service.ts`
  (+ `report-generate-public.service.ts`, `report-generated.service.ts`),
  `report-acl.service.ts`, `report-api-key.service.ts`,
  `report-broadcasting.service.ts`, `report-subscription.service.ts`,
  `report-history.service.ts`, `report-import.service.ts`,
  `report-marketplace.service.ts`, `report-metrics.service.ts`,
  `report-pki.service.ts`, `report-v1-api.service.ts`. (Heavier report engine
  internals live under `src/server/reports/`.)
- **Portal** — `portal.service.ts`, `portal-auth.service.ts`,
  `person-account.service.ts` (magic-link + OTP), and the per-area
  `portal-{dashboard,documents,forms,calendar,certificates,library,
  notifications,help,staff,assistant}.service.ts`.
- **Sync (v3)** — `sync.service.ts` + per-entity
  `sync-{bfa,consent,dms,form-definition,form-response}.service.ts`,
  `sync-conflict.service.ts`, `sync-registry.ts`, `sync-apply-types.ts`.
- **Anonymizer** — `anonymizer.service.ts`, `anonymizer-preset.service.ts`.
- **Platform / ops** — `system-settings.service.ts`, `system-log.service.ts`,
  `entity-log.service.ts`, `health.service.ts`, `telemetry.service.ts`,
  `search.service.ts`, `geocoding.service.ts`, `sms.service.ts` (Vonage;
  `SMS_PROVIDER=stub` in dev), `bug-report.service.ts`,
  `marketplace.service.ts`, `client-events.service.ts`,
  `ai-usage.service.ts`, `monitoring-log.service.ts`,
  `infra-metrics.service.ts`, `log-purge.service.ts`.

## Conventions

- Constructor/first arg is the request `ctx` (`{ user, prisma, redis, logger }`)
  or a `PrismaClient`/`Tx`. No global state.
- Return DTOs, not raw Prisma rows that leak relations.
- Throw `HttpError` subclasses from `../http/errors`; the wrappers map them.
- `*.service.test.ts` next to each unit (Vitest, mocked Prisma).

## Read first

- `.claude/rules/server-layer.md`, `.claude/rules/ai-service.md`,
  `.claude/rules/security.md`
