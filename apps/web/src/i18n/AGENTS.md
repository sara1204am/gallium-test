# AGENTS.md — apps/web/src/i18n

next-intl request-side configuration.

## Layout

- `request.ts` — `getRequestConfig`: resolves the active locale and assembles its
  messages for each request via `@/server/i18n/published-messages`
  (`getRuntimeMessages`). Keep this file to locale negotiation only.

## How i18n works here

- 7 locales: `en`, `es`, `fr`, `pt`, `de`, `it`, `ar` (`ar` is RTL).
- **The DB is the source of truth.** Each request renders the Translation
  Manager's latest PUBLISHED catalog (`translation_version.snapshotData`),
  **deep-merged over** the static `apps/web/messages/<locale>.json` **fallback**
  (DB wins per leaf; fallback-only keys are preserved). See
  `apps/web/src/server/i18n/published-messages.ts` — the DB slice is unflattened
  and Redis-cached per locale (`tm:published:db:<locale>`), cleared on publish.
  Any failure (DB/Redis down, nothing published) degrades to the static fallback,
  so SSR never throws.
- `messages/<locale>.json` is a **committed fallback only** — NOT rewritten on
  publish. Author/edit strings in `/admin/translations` (DB), then **Publish**;
  the change shows on the next request (open tabs are prompted to reload via
  `TranslationsRefreshBanner`). The browser also caches the full catalog
  (`I18nCatalogCache` → Dexie + `GET /api/i18n/catalog`).
- Both `useTranslations()` (client) and `getTranslations()` (server) read the
  merged result transparently.

## Conventions

- Never hardcode user-visible text — every string goes through a translation key.
- New strings are **DB-first**: add them in `/admin/translations` and Publish.
  `messages/<locale>.json` only needs an entry when it should resolve as a build
  fallback before/without a publish (e.g. infra strings shipped with the bundle).
- RTL must keep working — use logical CSS properties, never hardcoded left/right.
- Keep `request.ts` minimal; locale negotiation logic stays here.

## Read first

- `.claude/rules/i18n.md`
