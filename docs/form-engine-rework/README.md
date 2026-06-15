# Form Engine Rework — Continuous Development Kit

> **SESSION RESUME PHRASE (paste this to start/continue any session):**
>
> **Read AGENT.md, PROGRESS.md and PHASES.md in this repo, then continue from the first unchecked
> checkbox. Do not ask me anything — follow the rules in AGENT.md.**

This folder (`docs/form-engine-rework/`) is the **persistent brain** of the project. A fresh coding
agent with zero memory can build the whole thing from these files. Nothing important lives in chat.

| File | Purpose |
|---|---|
| `AGENT.md` | Operating contract: project summary, stack, autonomy rules, recovery protocol, Definition of Done. **Read first.** |
| `PHASES.md` | Phases 0→6 with tasks, checkboxes, and a runnable verification per phase. |
| `PROGRESS.md` | Append-only log; one entry per phase after its verification runs. |
| `DECISIONS.md` | Every choice made without asking, with reason + how to reverse. Seeded with locked decisions. |
| `REQUIREMENTS.md` | Numbered, testable acceptance criteria (R1–R15 + invariants). The final gate. |
| `env.formengine.example` | The only env values you may need; mock↔real switches (config-only). |
| `verify.sh` | Final end-to-end verification gate (Phase 6). |
| `2026-06-12-form-engine-rework-design.md` (in `docs/superpowers/specs/`) | The authoritative design SPEC. |

---

## What this builds (one paragraph)

Reworks Gallium's Form Engine (`/admin/form-engine` authoring + `components/forms` runtime +
`@ga10/shared` contracts) to reach **parity with the `zn45-forms` data model** (Angular reference;
model reused, components reimplemented in React). It fixes the central **convergence defect** (publish
wrote an authoring shape the renderer couldn't use) with one recursive `FormField` contract, one shared
`lowerSchema()`, one public `<Ga10Form>` door, and structured JSON `showOn` logic — then adds layout
containers, wizard, array/table repeatables, closes audited security gaps, removes debt, and adds a data
lifecycle/analytics layer. Greenfield: no production data, no back-compat.

## Operational note — set unattended mode BEFORE you start ⚠️

Configure your coding agent's **permission / approval mode for unattended execution first** (auto-approve
the tools it needs: shell, file edits, `pnpm`, `prisma`, `docker compose`, `git`). Otherwise per-command
approval prompts will break the non-stop flow the autonomy rules depend on. In Claude Code this is the
permission mode / allowlist in settings; do it before the first `Read AGENT.md`.

## Quick start

```bash
# 0. From repo root. Ensure .env exists and merge in the keys from:
#    docs/form-engine-rework/env.formengine.example   (defaults = zero-cost mock setup)

# 1. Local infra — free, no accounts (postgres, redis, minio, mailpit, clamav):
docker compose up -d

# 2. Install + DB (greenfield: reset is expected):
pnpm install
pnpm --filter @ga10/web prisma generate
pnpm --filter @ga10/web run db:reset
pnpm --filter @ga10/web run db:seed

# 3. Run the app (optional, for manual/e2e checks). Web is on port 3650:
pnpm dev:web

# 4. Tests:
pnpm --filter @ga10/shared test
pnpm --filter @ga10/web test -- src/components/forms src/components/form-engine

# 5. Final gate (Phase 6):
bash docs/form-engine-rework/verify.sh
```

## Build & verify with NO real external services (zero cost)

Everything passes with **`AI_MODE=mock`**, **`TURNSTILE_MODE=off`**, and only local `docker compose`
infra — **no paid API, no Cloudflare account, no external login.** The AI provider is the only
paid dependency and it is mocked by default. See `env.formengine.example`.

## Switching to real services (config-only, never code)

In the repo root `.env`:
- **AI:** `AI_MODE=live` + `AI_KEY` (+ `AI_BASE_URL`/`AI_MODEL` if needed).
- **Turnstile:** `TURNSTILE_MODE=test` (Cloudflare always-pass keys) or `live` + real keys.
- **Infra:** repoint `DATABASE_URL` / `REDIS_URL` / `MINIO_*` at remote hosts.

No source change is required for any of these. If you ever find yourself editing code to switch a
target, that's a bug — fix the seam, not the call site.

## Run the final verification

```bash
bash docs/form-engine-rework/verify.sh
```
Exit `0` = every automated criterion (R1–R15 + invariants) passed; then complete the short **manual
checklist** the script prints. This is the project's Definition-of-Done gate.

## Honest expectations

One autonomous pass realistically lands **Phase 0 + Phase 1 (convergence) solidly green**, and likely
**Phase 3 security** (well-scoped, test-anchored) and **Phase 4 cleanup**. **Phase 2** (recursive
rendering + a full DnD/bulk tree authoring UX) and **Phase 5** (schema evolution + analytics) are the
most likely to need a **second pass** — they are large and UX-heavy, and the documented fallbacks
deliberately let the agent ship a *minimal* version and defer the rich parts (logged in `DECISIONS.md`)
rather than stall. Expect the contract (Phase 1) to be the highest-value, most durable output: once it
is right, the rest is additive renderers. Treat any `DEFERRED` entries in `PROGRESS.md`/`DECISIONS.md`
as the precise to-do list for the next session — resume with the SESSION RESUME PHRASE above.

The agent will **not** ask you questions after Phase 0. It logs decisions and proceeds. Review
`DECISIONS.md` after a run to see what it chose; reverse anything you disagree with (each entry says
how).
