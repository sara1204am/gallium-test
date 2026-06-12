# AGENTS.md — apps/web/src/server/utils

**SERVER-ONLY** — never imported from a `'use client'` file.

## Purpose

Generic server-side helpers that the server layer needs without crossing the
hard `src/server → src/lib` (client) boundary.

## Key files

### Message-tree flattening
- `flatten-keys.ts` — `flattenKeys(tree, prefix?)` recursively flattens a
  next-intl nested JSON message tree into dot-notation keys
  (`{ auth: { login: { title } } }` → `{ "auth.login.title": ... }`). ICU
  strings pass through untouched; arrays are kept as JSON-stringified leaves.
  Exports the `NestedMessages` type.

## What it talks to

- Consumed by the translations services (`../services/translations/*`:
  `bootstrap`, `sync`, `import`).

## Critical files

- `flatten-keys.ts` — a DELIBERATE copy of the client-side
  `src/lib/utils/flatten-keys.ts`; the two MUST stay in sync. The duplication
  exists only because the server may not import from `src/lib`.
