---
name: next-intl
description: next-intl with DB-driven translations for Gallium. Use when adding a translation key, a new language, a namespace, ICU plurals, lazy-loaded messages, or when wiring the Next.js 15 middleware/i18n routing. Covers the project's custom Prisma loader (db:seed:i18n, i18n:sync scripts) — not the file-based next-intl default.
license: MIT
metadata:
  author: gallium
  version: "1.0"
---

# next-intl (DB-driven)

This project does **not** use next-intl's file-based messages. Translations live in Postgres (`i18nKey` + `i18nTranslation` tables) and are loaded by a custom server-side loader that wraps `getRequestConfig`.

## When to Use

- Add a new translation key → use the `add-translation-key` skill (workflow).
- Add a new locale / language.
- Use ICU plurals (`{count, plural, ...}`).
- Use namespaces to lazy-load a section's strings.
- Add a server-only string vs a client-only string.

## Architecture

```
prisma/schema.prisma
  i18nKey      (key, namespace, context)        -- one row per logical string
  i18nTranslation (keyId, locale, value, updatedAt) -- one row per (key, locale)

apps/web/src/server/i18n/
  loader.ts          -- reads from Prisma and returns the messages object
  request-config.ts  -- getRequestConfig() with the loader

apps/web/src/middleware.ts
  -- locale negotiation (Accept-Language + cookie)
```

## Adding a Key (the project's rule)

**Do not** edit `apps/web/messages/<locale>.json`. Add via the seed:

1. Run `pnpm --filter @ga10/web db:seed-i18n` after adding entries to `prisma/seed-i18n.ts`.
2. Or use the admin UI to edit translations.

The seed is the source of truth: it's diffed against the DB and only adds/updates missing keys.

## Server-Side Usage

In a Server Component:

```tsx
import { getTranslations } from 'next-intl/server'

export default async function Page() {
  const t = await getTranslations('beneficiaries.list')
  return <h1>{t('title')}</h1>
}
```

In a Route Handler / Server Action:

```ts
import { getTranslations } from 'next-intl/server'

export async function GET() {
  const t = await getTranslations('api.errors')
  return Response.json({ error: t('notFound') }, { status: 404 })
}
```

## Client-Side Usage

```tsx
'use client'
import { useTranslations } from 'next-intl'

export function SaveButton() {
  const t = useTranslations('common.actions')
  return <button>{t('save')}</button>
}
```

## ICU Plurals

```ts
// value: { one: '1 item', other: '{count} items' }
t('items', { count: 3 }) // → "3 items"
```

## Namespaces + Lazy Load

For a large module (e.g. reports), split into a namespace:

```ts
// loader for 'reports' loads only that namespace
const t = await getTranslations('reports')
```

The loader fetches each namespace on first access, then caches in memory for the request.

## Type-Safe Keys

`packages/shared` exports a `Messages` type that mirrors the seed. `t('non.existent.key')` is a TS error.

```ts
import type { Messages } from '@ga10/shared/i18n'
declare global { interface IntlMessages extends Messages {} }
```

## Anti-Patterns

1. **Editing JSON files directly** — bypasses the DB source of truth.
2. **Hardcoding strings in JSX** — every visible string needs a key.
3. **Using `useTranslations` in a Server Component** — use `getTranslations` from `next-intl/server`.
4. **One giant namespace** — split by feature for code-splitting.
5. **Skipping a translation** — the seed diff will fail in CI; add a value for every locale.

## Reference

- https://next-intl-docs.vercel.app
- Project: `apps/web/src/server/i18n/`, `prisma/seed-i18n.ts`, `apps/web/src/i18n/sync.ts`
