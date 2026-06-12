# Forge module (`/admin/forge`)

UI front-end for **Forge** — the AI code-generation pipeline that turns a plain-language
feature brief into a draft PR. This route is just the operator console; the real work is the
4-stage pipeline in `src/server/services/forge/`. Two-column screen: paste a brief on the left,
watch a live stage timeline + PR outcome stream in on the right.

## Structure

```
forge/
├── page.tsx         # RSC shell (fullWidthPage, breadcrumb/title/subtitle) + <ForgeClient/>
└── forge-client.tsx # 'use client' — brief textarea + "Load sample" + "Run Forge"; a minimal
                     #   SSE consumer over fetch (EventSource can't POST) that splits `\n\n` frames
                     #   and renders the 4 stages (extract→generate→apply→pr) with status pills
                     #   and the final RunOutcome (PR url/branch or manifest, plus errors).
```

## The pipeline (server, not in this dir)

`src/server/services/forge/`:
- `extract.ts` — stage 1: brief → structured extraction (entity/fields/etc.).
- `generate.ts` — stage 2: extraction → file edits.
- `apply.ts` — stage 3: write the generated changes.
- `pr.ts` — stage 4: open a draft PR. Two runtime modes: `gh` (shells `git` + `gh pr create --draft`)
  or `manifest` (writes `.forge-pr-manifest.json` when `gh` is missing / `FORGE_PR_MODE=manifest` /
  route disables `gh`). Returns `{ url, branch, mode }`.
- `orchestrator.ts` — `runForge(ctx, input, emitter)` drives the 4 stages and emits `ForgeStageEvent`s.
- `types.ts` — `ForgeStageEvent` / `ForgeRunOutcome` shared shapes.

## Conventions

- **i18n:** `useTranslations('adminPages')` → `forge.*` (`metaTitle`/`title`/`subtitle`/`brief`/
  `runForge`/`timeline`/`outcome`/`draftPr`/`manifestWritten`/...).
- **Endpoint:** `POST /api/admin/forge/run` — **SSE stream**, NOT JSON. Wire format
  `event: <name>\ndata: <json>\n\n`; events are `stage` (per-stage) and `done` (outcome).
  The route does NOT use `withAuth` (it needs a raw `Response`/`ReadableStream`); auth + CSRF
  are inlined and it gates on Casbin `forge` / action `run` (`aclEnforce`). Brief must be ≥30 chars.
- **No DB models, no repository.** Forge mutates the working tree / git, not Prisma.

## Notes

- The client reads CSRF from the `ga10_csrf` cookie and sends `X-CSRF-Token` manually.
- All styling is inline (no `.g-*`/Tailwind here); the stage status pills are hand-rolled.
