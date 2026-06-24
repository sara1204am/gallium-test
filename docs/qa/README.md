# QA Audits — Gallium (`@ga10/web`)

Durable, committed QA-audit knowledge produced by the [`qa-audit`](../../.claude/skills/qa-audit/SKILL.md) skill. These are **living docs**, not throwaway run output: each module has a **stable path** that the next run overwrites, so this folder is always "current state". Past runs are archived under [`history/`](history/) for the audit trail.

## Layout

| Path | What |
| --- | --- |
| [`README.md`](README.md) | This index — latest status per module. |
| [`shared-issues.md`](shared-issues.md) | **Systemic findings that repeat across modules — fix once.** Module reports link here. |
| [`findings.json`](findings.json) | Machine-readable companion (every finding, stable ID, `status`, acceptance test). Iterate/track fixes from here. |
| [`modules/<module>.md`](modules/) | Per-module report — **stable path, overwritten each run** (always current). |
| [`total.md`](total.md) | Latest full-app (total) audit. |
| [`history/<date>_<module>/`](history/) | Archived past runs (verbatim snapshots). |

## How to consume (for an AI resolving these)

1. Start with [`shared-issues.md`](shared-issues.md) — 7 issues account for a large share of the findings; fixing each clears the linked finding in every module at once.
2. Then open the module report for module-specific findings. Each finding has a **stable ID** (`BEN-P1-001`), a **copy-pasteable Repro block**, a **Fix**, a `Where (path:symbol)`, and — when it slipped past the suite — an **Acceptance test** (the exact regression assertion to add).
3. Use [`findings.json`](findings.json) to iterate deterministically and flip `status` (`open → in-progress → fixed`) as you resolve each ID. Reference the ID in the commit/PR.
4. **Line numbers may have drifted** — locate by the function/symbol name (the primary anchor); the line is a hint as-of the report's `commit`.

## Latest status per module

Severity pair = technical level · human band (`P0 · High` / `P1 · Medium` / `P2 · Low`). Verdict: ✅ ready · ⚠️ ready-with-risks · ⛔ blocked (any P0).

| Module | Report | Commit | Date | P0 | P1 | P2 | Verdict |
| --- | --- | --- | --- | --- | --- | --- | --- |
| **total** (all modules) | [total.md](total.md) | `4dd063e8` | 2026-06-23 | 2 | 8 | 17 | ⛔ BLOCKED |
| beneficiaries | [modules/beneficiaries.md](modules/beneficiaries.md) | `4dd063e8` | 2026-06-23 | 1* | 5 | 13 | ⛔ (repo gate) |
| form-engine | [modules/form-engine.md](modules/form-engine.md) | `858b8958` | 2026-06-23 | 2 | 3 | 2 | ⛔ BLOCKED |
| reports | [modules/reports.md](modules/reports.md) | `858b8958` | 2026-06-24 | 0* | 5 | 9 | ⚠️ |
| dms | [modules/dms.md](modules/dms.md) | `858b8958` | 2026-06-23 | 0* | 4 | 7 | ⚠️ |
| offices | [modules/offices.md](modules/offices.md) | `858b8958` | 2026-06-23 | 0* | 2 | 10 | ⚠️ |
| user | [modules/user.md](modules/user.md) | `110a26f4` | 2026-06-23 | 0* | 1 | 9 | ⚠️ |
| inbox | [modules/inbox.md](modules/inbox.md) | `858b8958` | 2026-06-24 | 0* | 0 | 10 | ⚠️ |

\* Per-module runs carry the **repo-wide gate P0s** ([`SHARED-001`](shared-issues.md#shared-001) typecheck; [`SHARED-004`](shared-issues.md#shared-004) anonymous-form) — these **block ship for the whole repo** regardless of a module's own P0 count. A module showing `0` P0 is clean *within its own surface*; the repo is **⛔ BLOCKED** until SHARED-001 + the SHARED-004 form P0 are fixed.

## Recommended global fix order

1. [`SHARED-001`](shared-issues.md#shared-001) — ioredis dedupe (unblocks the build / typecheck).
2. [`SHARED-004`](shared-issues.md#shared-004) — `PUBLIC_PATHS` (restores the anonymous form flow, Report-as-API, verify/CRL) **with** the public-submit re-validation so it doesn't open an anonymous injection hole.
3. [`SHARED-002`](shared-issues.md#shared-002) — structural `ZodError` detection (form-engine + portal 500→400).
4. [`SHARED-003`](shared-issues.md#shared-003) — `super_admin` role-name (restores reports visibility).
5. [`SHARED-006`](shared-issues.md#shared-006) — upload magic-byte + AV across avatar/DMS/form-engine.
6. [`SHARED-005`](shared-issues.md#shared-005) — dev CSP for MinIO (unblocks local upload/preview/avatars).
7. [`SHARED-007`](shared-issues.md#shared-007) — ES i18n leakage + a CI gate; route hardcoded static-schema strings through `useTranslations()`.
8. Then the module-local findings (see each report's own *Recommended fix order*).
