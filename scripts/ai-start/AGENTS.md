# AGENTS.md — scripts/ai-start

## Purpose

Backs `pnpm ai:start` (entry: `scripts/ai-start.mjs`): a self-contained,
cross-platform CLI that **discovers** the project's AI components (skills,
agents, sub-agents), **starts** (validates) them, is **idempotent** across runs,
supports **selective restart**, and can **export** a bilingual (ES/EN) Markdown
report. No process is spawned — components here are declarative definitions, so
"start" means discover → parse → validate, and "running" means recorded in a
local state file.

## What lives here

- `model.mjs` — shared contract: `Component`/`Validation`/`State` typedefs, `componentKey`, `hashRaw`, `diffComponents`. Import this for the data shape.
- `config.mjs` — `loadConfig(root)` merges the optional root `ai.config.json` over `DEFAULT_CONFIG` (the component-type registry).
- `discover.mjs` — `discover(root, config)` scans each configured source (`kind: 'glob'` for skills, `kind: 'manifest'` for agents/sub-agents) → `Component[]`.
- `validate.mjs` — pure `validateComponent(component, all)` → `Validation` (i18n-free; returns a `reasonCode`).
- `state.mjs` — `loadState` / `saveState` for `.ai-start-state.json` (idempotency, content-hashed).
- `menu.mjs` — `restartMenu(rl, active, t)` interactive selective-restart picker (RF-05).
- `report.mjs` — `renderReport(...)` (pure Markdown) + `writeReport(...)` (I/O).
- `i18n.mjs` — bilingual catalog, `makeT(lang)`, `normalizeLang`, `translateReason`.
- `ai-start.test.mjs` — `node --test` suite (run via `pnpm ai:start:test`).

The entry point itself is one level up at `scripts/ai-start.mjs`.

## Conventions

- ESM `.mjs`, Node ≥22, **Node stdlib only — no new dependencies**.
- Reuse the shared CLI helpers in `scripts/bootstrap/ui.mjs` (`ok/warn/error/banner/ask`, colors) and `scripts/bootstrap/os.mjs` (`detectOs`).
- All user-facing text goes through `i18n.mjs` `t(key)` — never hardcode ES/EN in modules. Validation stays i18n-free via `reasonCode`s mapped to `reason.*` keys.
- Keep leaf modules pure where possible (validate/report-render/model); confine I/O to discover/state/report-write/entry.
- **Extensibility (RNF-04):** add a new component type by appending one entry to `ai.config.json` `componentTypes` — no code change.

## Related rules / skills

- `.claude/rules/prompts-confirmation.md` — minimize prompts; this CLI asks only for language, restart, and export.
- Reuses patterns from `scripts/bootstrap/*` and `scripts/kill-ports.mjs` (cross-platform stdlib style).

## Don't

- Don't add dependencies or shell-specific (`bash`/PowerShell) calls — portability is a hard requirement (RNF-01).
- Don't let one bad component abort the run — collect the error, report its reason, keep going (CA-06).
- Don't commit `.ai-start-state.json` or `ai-start-*.md` reports (gitignored).
