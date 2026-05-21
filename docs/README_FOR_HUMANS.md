# README for Humans — How the documentation system works

This file explains the *system* of documentation in this repo. It does not document the product itself — for that, start at [`INDEX.md`](./INDEX.md).

## The four layers

Gallium uses four complementary layers of written context. Each answers a different question:

| Layer | Question it answers | Lives in | Loaded |
|---|---|---|---|
| **`AGENTS.md`** (hierarchical) | "What is in *this directory*, and what local rules apply?" | One per important directory | Read by agents when editing a file in that dir |
| **`.claude/rules/*.md`** | "Given the file I am editing, what rules apply?" | `.claude/rules/` with `paths:` glob frontmatter | Auto-applied by glob match |
| **`.claude/skills/*/SKILL.md`** | "How do I perform task *X* end-to-end?" | `.claude/skills/<task>/` | Invoked by name (`/skill-name` or matched intent) |
| **`docs/project-intelligence/`** | "What is the product? Why is the architecture this way?" | This folder | Read on demand for context |

The first three (the *operational layer*) are tactical: they tell the agent *how to do things correctly* in a specific spot. This folder (the *intelligence layer*) is strategic: it tells the agent *what the product is* and *why the architecture is shaped this way*.

The two layers are deliberately separate. The operational layer changes whenever code structure changes. The intelligence layer changes only when product direction or architectural decisions change — which is rarer.

## Why this exists

A fresh conversation with an AI agent loses everything that was not written down. Before this folder existed, an agent would have to:

- Read `reqs.md` (247 KB, dense, mostly historical).
- Grep the Prisma schema to guess at the domain.
- Read `git log` to reconstruct recent direction.
- Read every `.claude/rules/*.md` to reconstruct decisions.

This folder collapses that into roughly 6 short files. The trade is *write cost now* for *read cost forever after*.

## Maintenance policy

**These documents live in the codebase and are versioned with it.** They are not a wiki, not a Notion page, not "documentation that someone will update later".

The rule is **same-PR updates**. Concretely:

- A new bounded context, a renamed entity, a Prisma model that didn't exist before → update `business-domain.md` in the same PR.
- A new architectural decision (a new external service, a new transport, a new boundary) → add an entry to `decisions-log.md` and one row in `adr-index.md` in the same PR.
- A new top-level directory under `apps/` or `packages/`, or a new important subdirectory → update `navigation.md` in the same PR.
- A new stack piece (a new database, a new queue, a new framework) → update `technical-domain.md` in the same PR.

If the change does not match one of these triggers, this folder probably does not need to change. Most PRs do not touch these docs.

## Document length budget

Each file should stay **under ~300 lines**. If a file grows past that, either:

- Split it (e.g., split `business-domain.md` per bounded context).
- Move detail into the relevant `AGENTS.md` or `.claude/rules/*.md` and keep only the summary here.

The point of these docs is *fast orientation*, not exhaustive reference. The code is the source of truth.

## Adding an ADR

When you make an architecture decision worth recording:

1. Append an entry to `decisions-log.md` at the **top** (newest first), using this template:

   ```markdown
   ## ADR-NNN: <short title>

   **Date:** YYYY-MM-DD
   **Status:** accepted
   **Context:** 1–2 sentences. What was the situation that forced a decision?
   **Decision:** 1 sentence. What did we decide?
   **Consequences:** 1–2 sentences. What does this make easier? Harder?
   **References:** relevant file paths, rule files, or skills.
   ```

2. Add a row to `adr-index.md`:

   ```
   | ADR-NNN | <short title> | accepted | YYYY-MM-DD |
   ```

3. If the decision supersedes a prior one, change the prior entry's status to `superseded by ADR-NNN` in both files.

Number ADRs sequentially. Never renumber.

## Bootstrap note

The initial ADRs in `decisions-log.md` are a **best-effort retroactive reconstruction** from rules, AGENTS files, and git history. They are marked accordingly. Treat them as approximate. Only ADRs added going forward are authentic.

## Automation

A small Node script keeps the mechanical parts of these docs in sync with the codebase:

- `pnpm docs:generate` — refreshes the AUTO blocks (AGENTS.md inventory + rules inventory + skills inventory in `navigation.md`, ADR table in `adr-index.md`).
- `pnpm docs:check` — same scan, writes nothing, exits non-zero if anything would change or if a validation fails. Suitable for pre-commit or CI.
- `pnpm docs:test` — runs the parser and renderer unit tests.

The script **never writes narrative**. It only refreshes inventories and validates drift:

- Broken relative links inside `docs/**/*.md`.
- Prisma models in `schema.prisma` not mentioned in `business-domain.md` or `business-tech-bridge.md`.
- Top-level subdirs of `apps/web/src`, `apps/worker/src`, `packages/` not mentioned in `navigation.md`.
- ADR headers missing `**Date:**` or `**Status:**` metadata.
- Bounded-context sections in `business-domain.md` with no backticked entities.

False positives can be whitelisted in `scripts/docs/manifest.json`. See `scripts/docs/README.md` for details.

## What this folder is NOT

- Not a wiki for half-baked notes.
- Not a place for transient meeting decisions, sprint plans, or status updates.
- Not a substitute for `reqs.md`, which remains the long-form product spec.
- Not a place to duplicate `AGENTS.md` content.

If you find yourself writing something that doesn't fit one of the six files in `project-intelligence/`, it probably belongs in a `.claude/rules/*.md`, an `AGENTS.md`, or a code comment.
