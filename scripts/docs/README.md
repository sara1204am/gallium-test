# `docs/` generator + validator

Keeps the inventories inside `docs/project-intelligence/navigation.md` and
`docs/project-intelligence/adr-index.md` in sync with the actual state of
the codebase. Also validates that the hand-written narrative docs have not
drifted away from the schema, the directory tree, or the rules/skills set.

The prose sections of every doc (everything outside `<!-- DOCS:AUTO:START -->`
markers) are **never touched** by the generator. This script does not produce
narrative.

## Commands

| Command | What it does |
|---|---|
| `pnpm docs:generate` | Scan + rewrite the AUTO blocks. |
| `pnpm docs:check` | Same scan; writes nothing; exits 1 if a block would change or a validation fails. |
| `pnpm docs:test` | Runs the parser + render unit tests (`node:test`). |
| `node scripts/docs/scan.mjs` | Prints a short human-readable summary of the scan. |
| `node scripts/docs/scan.mjs --json` | Raw scan payload to stdout. |
| `node scripts/docs/generate.mjs --json` | Same as `scan.mjs --json`. |

## What gets regenerated

| File | Block id | Content |
|---|---|---|
| `docs/project-intelligence/navigation.md` | `agents-md-inventory` | Table of every `AGENTS.md` in the repo with its first prose line. |
| `docs/project-intelligence/navigation.md` | `rules-inventory` | Table of every `.claude/rules/*.md` with heading and glob count. |
| `docs/project-intelligence/navigation.md` | `skills-inventory` | Table of every `.claude/skills/*/SKILL.md` with `description:` frontmatter. |
| `docs/project-intelligence/adr-index.md` | `adr-table` | The full ADR table, derived from the headers in `decisions-log.md`. |

## What gets validated (not regenerated)

| Check | Failure means |
|---|---|
| Broken relative link in `docs/**/*.md` | A `[txt](path.md)` points at a file that doesn't exist. |
| Prisma model not mentioned | A `model X` in `schema.prisma` has no occurrence in `business-domain.md` or `business-tech-bridge.md`. Whitelist with `manifest.ignored_prisma_models`. |
| Top-level dir not mentioned | A direct subdir of `apps/web/src`, `apps/worker/src`, or `packages` is absent from `navigation.md`. Whitelist with `manifest.ignored_top_level_dirs`. |
| ADR metadata missing | An `## ADR-NNN:` header lacks `**Date:**` or `**Status:**` on the next lines. |
| Empty bounded context | A `### N. <name>` section under "Bounded contexts" in `business-domain.md` has no backticked identifiers. |

## How it works

```
                  ┌──────────────────────────────────────┐
                  │  scripts/docs/parse-adr.mjs          │
                  │   "## ADR-NNN" headers + metadata    │
                  ├──────────────────────────────────────┤
                  │  scripts/docs/parse-prisma.mjs       │
                  │   "model X { }" → sorted names       │
                  └────────────────┬─────────────────────┘
                                   │
                  ┌────────────────▼─────────────────────┐
                  │  scripts/docs/scan.mjs               │
                  │   walks repo for AGENTS.md           │
                  │   reads top-level dirs               │
                  │   reads .claude/rules + .claude/skills│
                  │   parses prisma + ADRs               │
                  └────────────────┬─────────────────────┘
                                   │
            ┌──────────────────────┼──────────────────────┐
            ▼                                             ▼
  ┌─────────────────────┐                       ┌─────────────────────┐
  │ scripts/docs/       │                       │ scripts/docs/       │
  │ render.mjs          │                       │ validate.mjs        │
  │  splice AUTO blocks │                       │  links, prisma,     │
  │  into nav + adr-idx │                       │  dirs, ADRs, ctxs   │
  └─────────────────────┘                       └─────────────────────┘
                                   │
                  ┌────────────────▼─────────────────────┐
                  │  scripts/docs/generate.mjs           │
                  │   CLI: --check, --json, --quiet      │
                  └──────────────────────────────────────┘
```

Zero npm dependencies. Pure Node ESM (`node:fs/promises`, `node:test`,
`node:assert`). Mirrors the conventions of `scripts/orchestration/`.

## Manifest

`manifest.json` carries the whitelist:

```json
{
  "ignored_prisma_models": ["casbin_rule"],
  "ignored_top_level_dirs": ["apps/web/src/styles", "apps/web/src/stories"]
}
```

Add entries here only when `validate.mjs` reports a false positive. The
default is to update the docs, not the manifest.

## Adding a new AUTO block

1. Decide which doc file should host the block and what its `<id>` will be
   (kebab-case, unique per file).
2. Add a renderer function in `scripts/docs/render.mjs` that takes the scan
   payload and returns a markdown string.
3. Call `spliceBlock(text, '<id>', renderer(scan))` inside `render()`.
4. Add the marker pair to the target doc:
   ```
   <!-- DOCS:AUTO:START <id> -->
   <!-- DOCS:AUTO:END <id> -->
   ```
   (Or let `spliceBlock` append on first run.)
5. Add a unit test for the renderer in `generate.test.mjs`.

## Adding a new validation

1. Add a function to `scripts/docs/validate.mjs` that returns `string[]` of
   error messages.
2. Call it from `validateAll(scan)`.
3. Add a test in `generate.test.mjs` if the logic is non-trivial.
4. If the check can produce well-known false positives, add a whitelist key
   to `manifest.json` and consume it in the new validator.

## Files

```
scripts/docs/
├── README.md            this file
├── manifest.json        whitelist for false positives
├── parse-adr.mjs        ADR header + metadata extractor
├── parse-prisma.mjs     prisma model name extractor
├── scan.mjs             filesystem walker + aggregator
├── render.mjs           AUTO block splicer + table renderers
├── validate.mjs         5 drift checks
├── generate.mjs         CLI entry — `pnpm docs:generate`
└── generate.test.mjs    node:test — parsers + render
```

## CI gating (deferred)

`pnpm docs:check` returns exit 1 on stale AUTO blocks or validation failures.
Wiring it into `.github/workflows/` or a pre-commit hook is intentionally
deferred — see `docs/README_FOR_HUMANS.md` for the maintenance policy.
