# AGENTS.md — packages/shared

Types, Zod schemas, and pure shared logic used by both `apps/web` and `apps/worker`. Published as `@ga10/shared` (TS source consumed directly — `main`/`types` point at `src/index.ts`).

## Layout

- `src/types/` — TypeScript types (form-engine, forms, ws-events, jobs, agent-*, reports, report-canvas, alert, anonymizer, dashboard, route-modal, library-upload).
- `src/schemas/` — Zod schemas (auth, common, dms, upload, import-registry, form-engine, forms, form-field, report-canvas, recognized-spec, library, portal, dashboard, bug-report, client-events).
- `src/forms/` — form-engine logic (`lower-schema`, `show-on`, `nodes`, `rename`).
- `src/reports/` — report rendering/calc engine (backend-html-renderer, calc-eval, pivot-model, table-*, render-utils, lint-template) + `reports/pki/` signing helpers.
- `src/report-canvas/` — canvas expression evaluation.
- `src/dsl/` — small expression DSL (lexer / parser / evaluator).
- `src/crypto/` — `secret.ts`.
- `src/dashboard/` — `ai-heuristic`; `src/constants/` — dashboard catalog.
- `src/roles.ts`, `src/sync.ts`, `src/anonymizer-faker.ts` — top-level shared logic.
- `src/index.ts` — barrel. Subpath exports also exist (`./types/*`, `./schemas/*`, `./crypto/*`, `./reports/*`, `./report-canvas/*`, `./anonymizer-faker`).

## Rules

- Runtime deps are intentionally minimal but not zod-only: `zod`, `pdf-lib`, `@signpdf/*`, `node-forge`, `qrcode` (PDF/PKI signing + QR). Do not add UI/framework deps.
- No imports from `apps/*` (that would create a cycle).
- Pure functions only; no side effects on import.
