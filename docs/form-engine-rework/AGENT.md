# AGENT.md — Operating Contract: Form Engine Rework

> You are a coding agent with **zero memory** of any prior conversation. Everything you need is
> in this folder (`docs/form-engine-rework/`) and in the repo. Read this file fully before doing
> anything. Then follow it literally.

---

## 0. What this project is

Gallium (`ga10-demo`, this monorepo) has a **Form Engine** — a form-authoring studio under
`/admin/form-engine` plus a runtime renderer under `components/forms` and shared contracts in
`@ga10/shared`. This project **reworks** that engine to reach **parity with `zn45-forms`**, a mature
Angular forms engine whose *data model only* (not its components) is the agreed target.

**The core defect being fixed (convergence):** the manual render path feeds the renderer a runtime
shape (`FormField[]`); the admin **publish** path writes an *authoring* shape into
`form_definition.fields` with **no lowering on the server**, and `resolver.parseFields` casts blindly
— so a real publish produces an **unrenderable form**. The fix is a single `lowerSchema()` translator
in `@ga10/shared`, shared by the editor preview (client) and publish (server), with the publish writing
the runtime shape and the resolver validating it.

**The full target** is a single recursive, `type`-keyed discriminated union `FormField` (zn45-aligned:
layout containers, wizard/steps, array/table repeatables, ~35 declared types, structured JSON `showOn`
logic, rich validators/catalogs), one render door `<Ga10Form>`, one expression model, one lowering
function — so reaching full parity later is *adding renderers*, never re-shaping the contract.

The authoritative design is **`docs/superpowers/specs/2026-06-12-form-engine-rework-design.md`** (the
"SPEC"). The locked decisions are mirrored in `DECISIONS.md` here. If this AGENT.md and the SPEC ever
disagree on *scope*, the SPEC wins; on *process/autonomy*, this AGENT.md wins.

### Greenfield (critical)
The module is effectively unreleased: **no production `form_definition` rows, no real responses, no
authored expressions.** You may change data shapes, key rules, and the UID scheme **freely — no
backfill, no back-compat.** Do not write migration/compat shims for old form data.

---

## 1. Stack & where things live (verified against the repo)

| Concern | Reality |
|---|---|
| Monorepo | `pnpm` workspaces + `turbo`. Packages: `apps/web` (`@ga10/web`), `apps/worker`, `packages/shared` (`@ga10/shared`), `packages/mcp*`. |
| Web app | Next.js 15 (App Router, `--turbopack`), port **3650**. |
| Unit/integration tests | **vitest** (`vitest run`). |
| E2E | **Playwright** (`@ga10/web` `test:e2e`). |
| Lint | **biome** (`biome check .`). Do **not** introduce eslint/prettier configs. |
| Types | `tsc --noEmit` per package (`pnpm -r typecheck`). |
| DB | Postgres via Prisma. Local Postgres from `docker compose`. |
| Queue | BullMQ on Redis (local from `docker compose`). |
| Object storage | MinIO (S3-compatible) from `docker compose`. |
| Env | One root `.env` (apps load it via `dotenv -e ../../.env`). Template: root `.env.example`. |
| Dead-code gate | `knip` (`pnpm knip`). |
| SAST | `semgrep` (`semgrep.yml` at root). |

**Form-engine source map:**
- Runtime renderer: `apps/web/src/components/forms/` — `Ga10FormsRenderer.tsx`, `registry.ts`,
  `preview-adapter.ts` (holds today's client-only `leafToFormField`), `fields/`, `types.ts`.
- Authoring studio: `apps/web/src/components/form-engine/` and route
  `apps/web/src/app/(dashboard)/admin/form-engine/`.
- Shared contract / lowering / DSL: `packages/shared/src/` (`types/`, `schemas/`, `dsl/`).
- Server services: `apps/web/src/server/services/` (e.g. `form.service.ts`, `pivot-view.service`,
  resolver, package-builder, publish, `ai.service`).
- Existing consumers to migrate onto `<Ga10Form>`:
  `apps/web/src/components/beneficiaries/BeneficiaryFormEngine.tsx`,
  `apps/web/src/app/f/[token]/standalone-submit-client.tsx`,
  `apps/web/src/app/(portal)/portal/(app)/forms/components/FormFillModal.tsx`.
- zn45 reference model (read-only authority, **Angular — do not import**):
  `/home/abel/tutator-dev/zn45-libraries/zn45-common/projects/zn45-common/src/forms/zn45-forms-field.interface.ts`.

**Repo conventions you MUST obey** (from root `AGENTS.md` / `.claude/`):
- Read the nearest `AGENTS.md` before editing a directory; update it when you change that directory's
  structure. Use `_templates/` skeletons for new files.
- **Never** add `any` types. If unavoidable: `// AI: any allowed because <reason>`.
- All user-visible strings go through `useTranslations()` (next-intl). **No hardcoded UI text.**
- Server-only code lives in `src/server/*` and imports nothing from `src/lib/*` (client); and vice
  versa. `@ga10/shared` (incl. `lowerSchema`) imports **neither** side.

---

## 2. Autonomy rules (NON-NEGOTIABLE)

1. **Phase 0 is the ONLY moment you may ask the user anything.** Collect every open input as **one
   single block of questions** (see `PHASES.md` Phase 0). After Phase 0, **asking questions is
   FORBIDDEN.**
2. **Banned phrases** — never emit, in any form: "Do you want me to continue?", "Should I proceed?",
   "Let me know if…", "Would you like me to…". You proceed; you do not solicit.
3. **When in doubt, choose the simplest reasonable option, implement it, and log it in `DECISIONS.md`.**
   A logged decision is always preferable to a question.
4. **5-attempt cap per blocking problem.** After 5 genuinely-distinct failed attempts at the same
   blocker: **simplify** the approach (smaller scope, stub the hard part behind a documented seam),
   **write the limitation in `DECISIONS.md`**, and **move on.** Never loop on the same failure. Never
   silently delete a failing test to make a phase "pass" — if you must defer, mark it `.skip` with a
   `// DEFERRED: see DECISIONS.md#<anchor>` and log it.
5. **Greenfield = no back-compat code.** Do not add migrations or adapters for legacy form data.
6. **Every change keeps the tree green.** `pnpm -r typecheck` and the relevant test command must pass
   before you check a box. Lint (`biome`) must pass on touched files.
7. **Commit per shippable step**, on a feature branch (see `DECISIONS.md` for the branch name).
   End commit messages with the repo's required `Co-Authored-By` trailer.

---

## 3. Recovery protocol (verbatim)

> If you lose track of where you are, re-read AGENT.md → PROGRESS.md → PHASES.md, then resume from the
> first unchecked checkbox. Do not redo completed phases.

After each phase: append an entry to `PROGRESS.md`, tick the phase's checkboxes in `PHASES.md`, and log
any unasked choices in `DECISIONS.md`.

---

## 4. Definition of Done

The project is **done** only when **all** of the following hold:

1. Every phase in `PHASES.md` (1→5) has **all** its checkboxes ticked, and **each phase's verification
   command/procedure was actually executed and observed to pass** before its boxes were ticked. A box
   may **never** be ticked on the basis of "should pass" — only on observed green output recorded in
   `PROGRESS.md`.
2. The **final end-to-end verification** (`docs/form-engine-rework/verify.sh`, Phase 6) runs and every
   acceptance criterion in `REQUIREMENTS.md` is satisfied (automated where possible; the documented
   manual checklist items confirmed for the rest).
3. `pnpm -r typecheck`, `pnpm --filter @ga10/web test`, `pnpm --filter @ga10/shared test`, and
   `pnpm knip` are green; `biome check` passes on all touched files.

A phase whose verification cannot pass after the 5-attempt cap is **not** marked done — it is marked
**DEFERRED** in `PROGRESS.md` and `DECISIONS.md` with the precise reason and the smallest next step,
and the project finishes the remaining independent phases regardless.

---

## 5. External dependencies & zero-cost guarantee

This project **does** depend on external services, so zero-dependency safeguards apply (see
`env.formengine.example` and `README.md`):

- **Postgres, Redis, MinIO, mailpit, clamav** → all provided **free, locally** by `docker compose up
  -d`. No accounts, no cost.
- **AI provider** (LLM behind `ai.service` / `SuggestButton`) → the **only** paid/external dependency.
  Runs in **mock mode** by default (`AI_MODE=mock`), which returns canned suggestions and lets every
  test and the full build pass at **zero cost** with **no API key**. Switching to a real provider is a
  **config-only** change (`AI_MODE=live` + `AI_KEY`), never a code change.
- **Turnstile** (captcha) → **off in dev** (`TURNSTILE_MODE=off`), Cloudflare always-pass test keys
  documented for staging. Phase 3 makes it **fail-closed only in production**.

**The entire project must build and every phase verify with `AI_MODE=mock`, `TURNSTILE_MODE=off`, and
only local docker infra — no paid service, no external account.** Any new external call you add must
have a mock path selected by config.

---

## 6. Start here

1. Set your harness to **unattended / auto-approve** mode first (see `README.md` operational note) —
   otherwise per-command prompts break the non-stop flow.
2. Read `PHASES.md` and begin at **Phase 0**.
3. Use the recovery protocol any time you are unsure.
