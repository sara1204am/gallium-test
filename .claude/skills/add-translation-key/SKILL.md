---
description: Add a translation key (or set of keys) and propagate to all languages.
---

# Add Translation Key

## Inputs

- Module (e.g. `beneficiaries.list`).
- Keys + English copy.

## Steps

1. Edit `apps/web/messages/en.json`. Insert under the module path.
2. Run `pnpm i18n:sync` — copies missing keys to other languages with `[TODO]` prefix.
3. For known languages where the team can translate immediately, replace `[TODO]` with the translation.
4. If the key is dynamic (per-tenant overridable), insert a row into `translation` table via seed/migration.
5. Use in components via `useTranslations('module')` (client) or `getTranslations('module')` (server).
6. Run `pnpm typecheck` (next-intl plugin validates keys).

## Key conventions (apply consistently)

- `<module>.title` — page / module title
- `<module>.description` — page description / help text
- `<module>.fields.<fieldName>` — form field labels
- `<module>.fields.<fieldName>.placeholder` — placeholders
- `<module>.fields.<fieldName>.error` — validation error messages
- `<module>.actions.<actionName>` — button labels
- `<module>.messages.<messageName>` — toast / alert messages
- `<module>.emptyState` — empty state text

## Rules

- `i18n.md`

## Validation

- Switching language renders the new copy.
- No console warning about missing keys.
