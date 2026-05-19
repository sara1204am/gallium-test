# AGENTS.md — apps/web/src/i18n

next-intl request-side configuration.

## Layout

- `request.ts` — `getRequestConfig`: resolves the active locale and loads its messages
  for each request.

## How i18n works here

- 7 locales: `en`, `es`, `fr`, `pt`, `de`, `it`, `ar` (`ar` is RTL).
- Static UI strings: per-locale catalogs in `apps/web/messages/<locale>.json`, read via
  `useTranslations()` (client) / `getTranslations()` (server).
- Dynamic / DB-stored strings: the `translation` model, surfaced via the
  `useDynamicTranslation` hook.

## Conventions

- Never hardcode user-visible text — every string goes through a translation key.
- Adding a key: use the `add-translation-key` skill so it propagates to all 7 locales.
- RTL must keep working — use logical CSS properties, never hardcoded left/right.
- Keep `request.ts` minimal; locale negotiation logic stays here.

## Read first

- `.claude/rules/i18n.md`
