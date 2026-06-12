---
description: Add a new feature module (entity domain) end-to-end across the stack.
---

# New Module

A complete vertical slice: DB → API → service → client repo wiring → page → tests.

## Inputs

- Entity name (e.g. `WorkSession`).
- Plural form.
- Fields and types.
- Permissions (which roles can CRUD).

## Steps

1. **Prisma**: add model in `apps/web/prisma/schema.prisma`. Run `add-prisma-migration` skill.
2. **Shared types**: `packages/shared/src/types/<name>.ts` — types + Zod schemas.
3. **Repository**: `apps/web/src/server/repositories/<name>.repository.ts`.
4. **Service**: `apps/web/src/server/services/<name>.service.ts`.
5. **Route Handlers** (skill `add-api-endpoint` for each):
   - `GET /api/<plural>` (list)
   - `GET /api/<plural>/[id]`
   - `POST /api/<plural>`
   - `PUT /api/<plural>/[id]`
   - `DELETE /api/<plural>/[id]`
6. **Casbin policies**: insert into `casbin_rule` via seed.
7. **Client**: register in `DataRepository` (no new class — uses generic).
8. **Sync**: register in `apps/web/src/lib/sync/sync-registry.ts` if offline-capable.
9. **Pages**: skill `new-page` for list + detail.
10. **Translations**: skill `add-translation-key` for module keys.
11. **Tests**: unit (service), integration (API), E2E (CRUD flow).
12. **AGENTS.md**: create at `apps/web/src/server/services/<name>/AGENTS.md` documenting the module.
13. **Orchestration registry**: run `pnpm orchestration:generate` so the new module appears in `orchestration-config.md` with the correct tier (the scanner classifies it automatically; add `orchestration:` frontmatter to its `AGENTS.md` only if you need to override).

## Rules

All of: `prisma.md`, `server-layer.md`, `data-layer.md`, `auth-acl.md`, `testing.md`, `i18n.md`, `react-patterns.md`.

## Module structure (target layout)

```
apps/web/src/app/(dashboard)/<plural>/
├── page.tsx               # List page (DataBrowser)
├── [id]/
│   ├── page.tsx           # Detail (Ga10FormsRenderer, read-only mode or edit)
│   └── edit/
│       └── page.tsx       # Edit form (Ga10FormsRenderer, mode="form")
├── loading.tsx
├── error.tsx
├── _components/           # Module-specific components
├── _schema.ts             # Form schema (Ga10Forms format)
└── AGENTS.md
```

## AI integration hooks (pick by use case)

- `useAIAutoSuggest` — text/select fields where users repeatedly enter similar values.
- `useAICapability('<key>')` — generic bridge for everything else (form assist, validation, pattern detection, chat, summarize). Declare a capability key; there are no per-use-case hooks.
- `useAIAgent` — multi-step tool-use tasks (Command Palette / agent UI).

`LocalSuggestionEngine` (Dexie) auto-learns from user input — no extra wiring needed once the hook is in place.

## Validation

- `pnpm typecheck && pnpm test && pnpm lint` pass.
- E2E creates, edits, deletes a record.
- Offline create syncs on reconnect.
