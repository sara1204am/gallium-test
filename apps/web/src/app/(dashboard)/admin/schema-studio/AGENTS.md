# Schema-studio module (`/admin/schema-studio`)

**Dev-only** AI-assisted Prisma schema editor. An admin writes a natural-language prompt; an LLM proposes a structured schema diff (a list of `ops`); the admin can preview the generated migration SQL + schema append, then apply it (writing real migration files) or undo an applied draft.

## Gating — important

- `page.tsx` calls `notFound()` unless `process.env.NODE_ENV === 'development'`, so in prod the page is a 404.
- The API routes additionally guard server-side (service returns 403). Treat this as a local-dev tool only.

## Structure

```
schema-studio/
├── page.tsx                  # RSC shell: dev-only gate + breadcrumb/title + <SchemaStudioClient/>
└── schema-studio-client.tsx  # 'use client' — owns EVERYTHING:
                              #   left: new-draft form (name/description/nlPrompt) + draft list
                              #   right: selected draft (nlPrompt, proposed diffJson, error), action row
                              #   (Preview = dryRun apply / Apply / Undo), preview pane (schemaAppend + migrationSql).
```

**No AppDialog / modal.** Single-page two-column layout (`grid 320px 1fr`); selection is in-component state. Undo uses native `confirm()`. A fixed bottom-right `notice` div is the toast. Plain `useState`.

## Backend

- Routes (`src/app/api/admin/schema-studio/`):
  - `GET` / `POST /api/admin/schema-studio` — list drafts / create draft (AI proposes diff).
  - `GET /api/admin/schema-studio/[id]` — draft detail (`nlPrompt`, `diffJson`).
  - `POST /api/admin/schema-studio/[id]/apply` — `{ dryRun, destructiveOk }` (preview or write migration).
  - `POST /api/admin/schema-studio/[id]/undo` — revert an applied draft (returns `rollbackSql`).
  - `POST /api/admin/schema-studio/[id]/seed`.
- Service: `src/server/services/schema-studio.service.ts` → Prisma model **`form_schema_draft`** (status `pending|applied|reverted|failed`).
- Diff engine: `src/server/schema-studio/diff-apply.ts` + `diff-types.ts`. AI prompts: `src/server/ai/prompts/schema-studio-diff.ts`, `schema-studio-seed.ts`. Zod: `src/server/http/schemas/schema-studio.ts`.
- Destructive ops (`dropModel`/`dropField`/`dropIndex`) require explicit `destructiveOk`.

## Conventions

- **i18n:** `useTranslations('adminPages')`, keys under `schemaStudio.*`. Note: low-level notices/errors in the client are still raw English strings (`Failed to load …`, `Apply failed: …`) — not all are translated yet.
