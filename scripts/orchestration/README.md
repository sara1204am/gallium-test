# Orchestration config generator

Keeps `orchestration-config.md` (at the repo root) in sync with the actual
shape of the codebase. Scans every workspace module, classifies it into a
model tier (Haiku / Sonnet / Opus) and an agent bucket, and rewrites the
fenced JSON block between the `<!-- AUTO:START -->` / `<!-- AUTO:END -->`
markers.

Prose sections of `orchestration-config.md` outside those markers
(preamble, "How to use") are never touched by the generator.

## Commands

| Command | What it does |
|---|---|
| `pnpm orchestration:generate` | Scan + rewrite the AUTO block in `orchestration-config.md`. |
| `pnpm orchestration:check`    | Same scan but writes nothing — exits 1 if the on-disk file is stale. Use in CI / pre-commit. |
| `pnpm orchestration:test`     | Runs the classifier and renderer unit tests (`node:test`). |
| `node scripts/orchestration/scan.mjs`         | Human-readable summary of every discovered module. |
| `node scripts/orchestration/scan.mjs --json`  | Raw scan payload (modules + snapshot) to stdout. |
| `node scripts/orchestration/generate.mjs --json` | Merged payload (scan + manifest) without writing. |

## How it works

```
                ┌──────────────────────────────────────────────┐
                │  scripts/orchestration/heuristics.mjs        │
                │   16 rules, first match wins                 │
                │   path → { tier, agent_id, complexity, … }   │
                └────────────────────┬─────────────────────────┘
                                     │
                ┌────────────────────▼─────────────────────────┐
                │  scripts/orchestration/scan.mjs              │
                │   walks 30 known module roots                │
                │   sums SLOC + file counts                    │
                │   reads `orchestration:` frontmatter from    │
                │     each AGENTS.md as an override            │
                │   applies SLOC-based tier promotion/demotion │
                └────────────────────┬─────────────────────────┘
                                     │
                ┌────────────────────▼─────────────────────────┐
                │  scripts/orchestration/render.mjs            │
                │   loads manifest.json (agents + playbooks +  │
                │     parallel_groups + guardrails)            │
                │   fills agent.scope from scan.byAgent        │
                │   validates referential integrity            │
                │   splices result into orchestration-config.md│
                └──────────────────────────────────────────────┘
```

### Classification heuristics

The 16 rules live in `heuristics.mjs`. Order matters: the **first** rule
whose `match(path)` returns `true` decides the verdict. Order rules from
most specific to most generic. Examples:

| Path                                                       | Rule              | Tier   |
|------------------------------------------------------------|-------------------|--------|
| `apps/web/src/server/auth/jwt.ts`                          | `security-auth`   | opus   |
| `apps/web/prisma/schema.prisma`                            | `prisma-data`     | opus   |
| `apps/web/src/server/services/form-engine/publish.ts`      | `forms-engine`    | opus   |
| `apps/web/src/server/services/ai-agent.service.ts`         | `ai-core`         | opus   |
| `apps/web/src/server/services/sync.service.ts`             | `offline-sync`    | opus   |
| `apps/web/src/server/services/billing.service.ts`          | `services-domain` | sonnet |
| `apps/web/messages/es.json`                                | `i18n`            | haiku  |
| `docker-compose.yml`                                       | `infra-ops`       | haiku  |

After the rule fires, `adjustForSloc(verdict, sloc)` may promote or demote
the tier:

- `tier === 'sonnet'` **and** `sloc > 8000` → promoted to `opus`.
- `tier === 'sonnet'` **and** `sloc < 200` **and** no cross-module exports → demoted to `haiku`.

`opus` modules are never adjusted.

### Per-module override

Add a YAML frontmatter block to any `AGENTS.md` to override the inferred
verdict for that module. All keys are optional; only the ones you set win.

```yaml
---
orchestration:
  tier: opus                          # haiku | sonnet | opus
  complexity: very-high               # low | medium | medium-high | high | very-high
  fan_out: high                       # low | medium | high | very-high
  agent_id: agent.security-auth       # any id from manifest.json → agents[].id
  depends_on: [shared-contracts, prisma-data]
  owns: [services, repository]
  skip: false                         # set true to exclude the module from the config
---
```

Re-run `pnpm orchestration:generate` after editing frontmatter.

### Hand-curated manifest

`manifest.json` owns everything that does **not** come from the filesystem:

- `agents[]`         — the 18 subagent definitions (id, model, triggers, responsibilities, rationale, parallel_group, depends_on).
- `parallel_groups[]`— wave structure (P0 → P3) with concurrency limits.
- `playbooks{}`      — named workflows that chain agent ids.
- `guardrails[]`     — invariants the orchestrator must respect.
- `defaults{}`       — model, max-parallel, isolation policy.

The renderer cross-checks every reference: a playbook step pointing at an
unknown agent, or a module pointing at an agent that does not exist, fails
generation with a clear error.

## Adding a new module

The orchestrator picks it up automatically — no manual registration:

1. Create the directory under one of the 30 known roots (e.g. `apps/web/src/server/services/<your-module>/`).
2. Run `pnpm orchestration:generate`.
3. If the auto-inferred tier looks wrong, add an `orchestration:` frontmatter block to the module's `AGENTS.md` and re-run.

If the new module lives **outside** the 30 known roots, edit the `ROOTS`
array in `scan.mjs` to add the parent directory.

## Adding a new classification rule

Open `heuristics.mjs`, insert a new entry in the `RULES` array **above**
any rule that would otherwise match the same paths, and add a test case
covering it in `heuristics.test.mjs`.

```js
{
  name: 'my-new-area',
  match: under('apps/web/src/some/new/area'),
  verdict: { tier: 'opus', complexity: 'high', fan_out: 'medium', agent_id: 'agent.my-area' },
},
```

If you introduce a new `agent_id`, also add the matching agent definition
to `manifest.json` — otherwise validation will fail.

## Files

```
scripts/orchestration/
├── README.md            this file
├── manifest.json        hand-curated agents, playbooks, guardrails
├── heuristics.mjs       16 path classification rules + SLOC adjustment
├── frontmatter.mjs      minimal YAML frontmatter parser
├── scan.mjs             walks the workspace, emits modules + snapshot
├── render.mjs           merges scan + manifest, splices the AUTO block
├── generate.mjs         CLI entry — `pnpm orchestration:generate`
└── heuristics.test.mjs  node:test — 46 cases
```

## CI gating (deferred)

`pnpm orchestration:check` returns exit 1 when the file is stale. Wiring
it into `.github/workflows/` (or as a pre-commit hook) is intentionally
deferred — see `orchestration-config.md` for the current policy.
