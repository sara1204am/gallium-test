---
description: The full-app QA audit for this repo. Runs a cheap deterministic gate (typecheck/lint/DB/tests/static) then an INTERACTION-DRIVEN deep pass per module (CRUD round-trips, combined filters verified against the result-set, valid+invalid payloads, anonymous + role-scoped flows, CRUD with DB read-back), then adversarially verifies every P0/P1 to kill false positives. Asks TOTAL vs PER-MODULE when invoked with no argument; total auto-discovers every module, per-module audits one module at higher depth. The cheap gate's result auto-scales the token spend. Finds real bugs the unit/e2e suites missed and tests what was never tested. Produces a committed, machine-iterable report set under docs/qa/ (stable per-module path + history snapshot + findings.json + shared-issues.md, stable finding IDs, copy-paste repros, acceptance tests) and leaves no debug artifacts. Flow DB → Functional → UX → UI. Run before a release, after a big merge, or to vet a branch.
---

# QA Audit

The QA audit for this repo. Two halves, fused:

- a **cheap deterministic gate** (typecheck, lint, DB validate/drift, clean-DB checks, unit tests, static) that catches structural P0s for ~0 agent tokens, then
- an **interaction-driven deep pass** that drives real behavior per module — CRUD round-trips, **combined filters verified against the result-set** (not the HTTP status), **valid AND invalid** payloads, **anonymous + role-scoped** flows, CRUD with **DB read-back** — the only thing that finds the bugs a page-load/status-code walk cannot see, then
- a mandatory **adversarial verify** stage: every P0/P1 candidate is re-run by 2 independent skeptics prompted to refute, so confirmed findings aren't plausible-but-wrong.

Goals, explicitly: surface **real bugs the unit/e2e tests miss**, **test what was never tested**, spend **as few tokens as the situation allows**, and leave behind a **clean, fix-ready, machine-iterable report set under `docs/qa/`** — durable committed docs an AI (or a human) can resolve from, not throwaway scratch.

> Stack facts (verify against code if stale): web app = `@ga10/web`, dev/e2e port **3650**, ~565 route handlers under `apps/web/src/app/api/**/route.ts`, Vitest units, Playwright e2e in `apps/web/e2e/*.spec.ts`, Prisma schema `apps/web/prisma/schema.prisma`, i18n `apps/web/messages/*.json` (en/es/fr/de/it/pt/ar; untranslated keys prefixed `[TODO]`/`[NEEDS REVIEW]`). Staff vs portal sessions use different JWT audiences (`aud:portal`). Seed creds: staff `<role>@ga10.com` / `sample` (incl. `admin@ga10.com`, `superadmin@ga10.com`); portal beneficiaries e.g. `ana.rivera11` / `sample` via `POST /api/portal/login {usernameOrEmail,password}`. Staff login: `POST /api/auth/login {email,password}` → httpOnly `ga10_token`/`ga10_refresh`/`ga10_csrf`; send `x-csrf-token` (= the csrf cookie) on mutations.

## Inputs & the TOTAL-vs-MODULE decision

The skill is invoked as `/qa-audit [arg]`. Resolve scope from `arg`:

1. **`arg` names a module** (e.g. `reports`, `module:portal`, `forms`) → run a **per-module deep audit** of that module at **higher depth** (see *Per-module mode*). Skip the questions.
2. **`arg` is `total` / `all` / `full`** → run a **total audit** (auto-discover every module). Skip the questions.
3. **`arg` is empty / ambiguous** → **ASK** with `AskUserQuestion`:
   - **Q1 — "Total audit or per-module?"** options: **Total (audit everything)** | **Per-module (deeper on one)**.
   - If **Per-module** → first run **Stage B discovery** (cheap) to get the **user-facing module tree**, then **ASK Q2 — "Which module?"**. The options must be the **sections/sub-modules the user actually sees in the nav** (from `nav-config.ts`, grouped Operations / Tools / Administration — e.g. `beneficiaries`, `dms`, `reports`, `library`, `inbox`, `offices`, `users`, `alerts`, `consent`, `catalogs`, `form-engine`, `anonymizer`, `translations`, `system-settings`, …), **plus** the `portal` tree. NOT the raw `/api/` folder list — a domain like `offices`/`users` lives under `/api/admin/*` and must still appear as its own selectable module. Because the tree has ~30 items (too many for 4 options), present **4 high-value quick options** and rely on **"Other"** for the rest, and **list the full nav tree (grouped by section) in the question text** so the user can type any item into Other. Map the answer to one module key + its routes (Stage B resolves the page href and the API group(s)).

A `+<N>k` token directive (e.g. `/qa-audit +500k`) raises the deep-pass fan-out/depth; with no directive the run self-scales to a lean default.

This is a confirmation the rubric *does* allow (genuine scope ambiguity — total vs one module changes the whole run). Do not ask anything else; everything below proceeds without prompting (except the one destructive-DB caveat).

## Severity rubric

Every finding carries **both** the technical level **and** a human severity band (`High` / `Medium` / `Low`) — they map 1:1, so report the pair, e.g. `[P0 · High]`, `[P1 · Medium]`, `[P2 · Low]`.

| Sev | Band | Meaning | Ship impact |
| --- | --- | --- | --- |
| **P0** | **High** (critical) | Broken core flow, data-corruption risk, server-side validation **bypass** (invalid payload persisted), build/typecheck/migration failure, crash, auth bypass | **Blocks ship** |
| **P1** | **Medium** | Functional defect with a workaround, failing non-smoke test, missing validation surfaced wrongly (e.g. **500 instead of 400**), UX dead-end, role mis-scoping | Fix before ship if feasible |
| **P2** | **Low** | Cosmetic, silent-degradation nit (200 with the wrong rows), inconsistency, warning, i18n `[TODO]`, perf nit | Track, non-blocking |

Map raw output to severity, don't inflate. A failed `typecheck`/migration/seed = **P0 · High**. A `400`-should-be returned as **`500` = P1 · Medium**. An invalid payload that **persists = P0 · High**.

---

## Flow

### Stage A — Deterministic gate (cheap; ~0 agent tokens — just classify command output)

Run these, capture output, classify. Independent commands can run concurrently. **Known environment gotchas are baked in below — heed them so you don't waste a turn rediscovering them.**

```
pnpm typecheck                                   # any error → P0
pnpm lint                                        # errors → P1, warns/infos → P2
node scripts/qa-audit/db-checks.mjs --json       # prisma validate + drift + destructive-DDL (there is NO `pnpm qa:db` script)
pnpm test                                        # unit/integration; fails → P0/P1 by criticality
pnpm doctor:json   ;  pnpm knip:check  ;  pnpm format:check
```

**Gotchas (observed; treat as priors, re-confirm cheaply):**
- **No `pnpm qa:db` script exists** — call `node scripts/qa-audit/db-checks.mjs --json` directly. It runs `prisma validate` (fail → P0), schema↔migration drift (`migrate diff --exit-code`; status 2 → P0), destructive-DDL scan (DROP TABLE/COLUMN → P2). Parse JSON: `error`→P0, `warn`→P2.
- **Drift is often "not checked"** — `db-checks.mjs` passes an empty shadow URL (parent process doesn't load `.env`). To verify drift manually you need a **reachable empty shadow DB**: `docker exec ga10-postgres psql -U ga10 -d ga10 -c "CREATE DATABASE ga10_shadow_qa;"` then `prisma migrate diff … --shadow-database-url postgresql://ga10:ga10dev@localhost:5433/ga10_shadow_qa --exit-code`. If it stays unverifiable, log it P2, don't fabricate a P0.
- **Root `db:*` scripts are broken on pnpm 9.15** (missing `exec` → "None of the selected packages has a 'prisma' script"). Use `pnpm --filter @ga10/web db:reset|db:seed` (web's own scripts: `dotenv -e ../../.env -- prisma migrate reset --force` / `tsx prisma/seed.ts`). The broken root scripts are themselves a **P1** finding.
- **`pnpm doctor:json` crashes on Windows** (`ERR_UNSUPPORTED_ESM_URL_SCHEME`, raw `D:\` into `import()`) → log *Not run*, not an app P0.
- **`pnpm knip:check`** — `knip` is often not installed → log *Not run*.
- **Unit tests:** expect 4 `session-channel` failures (BroadcastChannel not delivered in jsdom — env limitation → P1, quarantine candidate). The 570k-line jsdom CSS-parse flood is noise.
- **Verify DB is seeded** non-destructively before the deep pass: `docker exec -i ga10-postgres psql -U ga10 -d ga10 -t` with `select count(*) from beneficiary;` etc. (table `"user"` is a reserved word — quote it). If already seeded & healthy, **do NOT run a destructive `db:reset`** (the sandbox blocks it anyway and it wipes local data).
- **Start the app** (`pnpm dev:web`, port 3650) if not already serving; confirm `GET http://localhost:3650` → 200 before the deep pass. **Stop the dev server you started at the end** (it locks log files / the port).

### Stage A-gate — let the gate decide the deep-pass budget

- **Gate found a build/typecheck/migration/seed P0** → the app may not build, but the dev server usually still runs (turbopack transpiles without full type-checking). **Cap the deep pass to the critical subset** (forms/form-engine, reports, beneficiaries, admin, portal, catalogs) instead of a full fan-out — don't burn tokens deep-auditing a tree that won't compile.
- **Gate clean, or only P1/P2** → full fan-out across all discovered modules.
- **Per-module mode** → the gate still runs (cheap, useful context) but the deep pass targets the one chosen module at higher depth.

### Stage B — Discovery (cheap: list, don't read)

The **module list is the user-facing section tree**, not the API folder layout. Derive it from the nav config so a domain that lives under `/api/admin/*` (offices, users, alerts, …) still shows up as its own module:

- **Source of truth = `apps/web/src/components/AppShell/nav-config.ts` → `NAV_CATEGORIES`** (sections: `home`, `operations`, `tools`, `administration`; each `link(href, …)` is a selectable module — `/beneficiaries`, `/dms`, `/reports`, `/library`, `/inbox`, `/admin/offices`, `/admin/users`, `/admin/alerts`, `/admin/consent`, `/admin/catalogs`, `/admin/form-engine`, `/admin/anonymizer`, `/admin/translations`, `/admin/system-settings`, …). Read this file; it is the menu the user sees. Add **`portal`** (the `/portal/*` tree, `aud:portal`) as one more module — it's a separate nav not in `NAV_CATEGORIES`.
- **Resolve the chosen module to its routes:** the nav `href` is the **page route** (under `apps/web/src/app/(dashboard)<href>/` or `/portal<href>`); the **API surface** is the matching group — `/admin/offices` → `apps/web/src/app/api/admin/offices/**`, `/beneficiaries` → `apps/web/src/app/api/beneficiaries/**`, etc. (strip a leading `/admin/` only when there's no `/api/admin/...`; some domains sit at `/api/<x>`). List the module's full route handlers + its page(s).
- **TOTAL mode** still sweeps **every** `/api/**/route.ts` group (incl. non-nav/system ones like `auth`, `sync`, `search`, `health`) so nothing is missed; the nav tree is for **per-module selection** and for labelling.
- For the in-scope module(s), list existing specs (`apps/web/e2e/**`, `**/*.test.ts(x)`) so the deep pass targets **what those specs DON'T cover** (the point: "test what wasn't tested").

### Stage C — Deep interaction-driven pass (where the tokens go, and the real bugs hide)

Orchestrate via the **Workflow** tool (invoking this skill is the explicit opt-in). Each module agent is **INTERACTION-FIRST** — it exercises behavior, not status codes — and is given (1) the module's route handlers + service/repository, (2) the list of its existing specs. It must attempt, where supported:

- **CRUD round-trip** — create → read-back → update → read-back → delete → read-back-404; assert the **data persisted/changed/disappeared**, not just `2xx`.
- **Combined / stacked filters verified against the RESULT-SET** — named + advanced (base64-JSON) combos; assert **every returned row satisfies every condition**, disjoint filters return disjoint sets. A `200` with the wrong rows is the bug.
- **Validation with valid AND invalid payloads** — missing-required, wrong-type, unknown-field. Invalid must be **4xx with field errors, never 500, never silent-accept**. `500` on bad input = **P1**; invalid payload **persisted** = **P0**.
- **Anonymous / public flows** — repeat key reads/writes with an **EMPTY cookie jar**. Protected → 401; intended-public (single-use form links, public reports, CRL/verify) must be **reachable** (a 401 on a real public flow = **P0**). A Playwright/admin-cookie context masks this — force a clean jar.
- **Role-scoping cross-check** — same read as `admin@ga10.com` vs the seeded `super_admin` vs a portal beneficiary; compare row counts. A role silently seeing 0 rows is a real bug.
- **The untested gaps** — `test.skip`, wrong-shape fixtures, specs asserting HTTP status instead of data.

**Token discipline (the "spend less" half):** prefer **API-level** drivers (`curl.exe` + a per-agent cookie jar, or `APIRequestContext`) over a browser for Functional/DB — reserve the browser for Stage D; force **structured output** (schema below) — data, not prose; feed each agent the existing-spec list so it doesn't re-test green paths; clean up every temp record/spec created; **no commits**.

**Known priors to confirm/refute fast (do not assume still-true — re-test against the live app):**
- **`instanceof ZodError` across the `@ga10/shared` bundle boundary** → 500-not-400 on schema-invalid input in form-engine submit AND the whole portal surface (Next bundles a separate `zod` instance). One structural fix covers both.
- **`PUBLIC_PATHS` omissions** (`middleware.ts:81-123`) block documented-public endpoints: `/f`, `/api/forms/public` (a P0 — anonymous form flow dead), `/api/reports/verify`, `/api/reports/pki/crl`.
- **Public standalone submit** persists schema-invalid/unknown fields (no `buildResponseSchema` re-check) → becomes an anonymous P0 once `PUBLIC_PATHS` is fixed.
- **Role-name string match** `['admin','superadmin']` vs the seeded `super_admin` → super-admin sees 0 report rows (`office-scope.ts:43`).
- **`admin-user` schema** validates role/office ids as `.uuid()` but they're `VarChar(50)` → role/office assignment always 400 (the offices module already fixed this in `schemas/office.ts`).
- **Silent-degradation P2s:** malformed advanced filter swallowed (200, full list); non-whitelisted field dropped from AND group; sort by non-whitelisted field flips direction; `activeOnly` `z.coerce.boolean()` coerces every string to true.
- **CSP avatar block** (UI P2): MinIO presigned avatar on `http://localhost:9200/…` violates `img-src … https:`; key is double-wrapped.
- **Widespread `es` i18n `[TODO]`** (UX P2): ~2179 `[TODO]` + ~90 `[NEEDS REVIEW]` in the bundle; visible leakage on `/beneficiaries/new` and module chrome.
- **Portal `session_expired` redirect** — was a prior P0; last run it was **FIXED**. Re-confirm.

Per-module finding schema (force it): `{ module, layer:'DB'|'Functional'|'UX'|'UI', severity:'P0'|'P1'|'P2', title, evidence (request + actual response/row-count/DB read-back), path, repro, missedByTests:boolean }`.

### Per-module mode (higher depth)

When the scope is a single module, trade breadth for depth: instead of 1 agent, fan out **3–4 agents on that one module**, each a different lens — (a) CRUD + validation (valid/invalid/edge), (b) filters/pagination/sort verified against the result-set, (c) auth + anonymous + role-scope + IDOR/tenancy, (d) that module's UX/UI (its routes' console/i18n/modals/states). Then the same adversarial verify. Also pull the module's full route list and hit **every** endpoint, not a sample.

### Stage D — UX / UI pass (Playwright MCP, lean)

Drive `mcp__playwright__*` across a **representative route per in-scope module** (not all 47 with full snapshots — the token trap). Per route: capture **console** errors (CSP avatar block, `IntlError`); count `[TODO]`/`[NEEDS REVIEW]` via `browser_evaluate` on **`document.body.innerText`** (NOT a raw `fetch` of the route — that returns the whole RSC message bundle and over-counts ~2179); check empty/loading/error states (slow first paint ≠ hang); open the module's primary **modal** (z-index above tables, typography matches); confirm primary actions aren't dead-ends (intercepting modal routes that keep the URL are by-design). **Walk the portal** (`aud:portal`) too. Take screenshots **only as transient evidence** — they are summarized into the report as text and then deleted (see *Output*).

### Stage E — Adversarial verify (kill false positives — non-optional)

For every **P0/P1 candidate**, spawn 2–3 verifiers, each prompted to **REFUTE** (default `refuted:true` if uncertain), re-running the repro against the live app. Keep majority-confirmed; downgrade/drop the rest with a note. P2 cosmetics may skip heavy verify. Verify against the **result-set / persisted data / clean-context repro**, not the original claim — the verifier may also **correct severity** (last run: 1 P0→P1, 2 P1→P2).

### Stage F — Consolidate → the report set under `docs/qa/`

Merge gate + confirmed deep + Stage-D findings into the structure below. Sort by severity. Mark deep-only findings `🔬`. Embed all evidence **inline as text** (so the report stands alone — no dangling pointers). Include the two value-prop sections. Then produce the machine-readable + cross-module companions (see *Output*). Each finding MUST carry:

- **A stable ID** — `<PREFIX>-<P0|P1|P2>-NNN`, numbered within each severity in document order. The prefix is the module key uppercased/abbreviated and **stays constant across runs** so an ID survives re-audits: `TOT` (total), `BEN` (beneficiaries), `OFF` (offices), `USR` (user), `DMS` (dms), `FE` (form-engine), `RPT` (reports), `INB` (inbox); for a new module pick a short stable prefix and record it in `findings.json`. Put the ID at the **start of the heading**: `### [BEN-P1-001] [P1 · Medium] …`. Reuse the same ID for the same defect on a re-run.
- **A copy-pasteable Repro block** (every P0/P1) — a fenced, runnable snippet derived from the evidence (`curl.exe` + cookie jar + `x-csrf-token`, empty jar for anon flows, `docker exec ga10-postgres psql …`, or concrete browser/DOM steps for UI/i18n), with `# expect: … → actual: …`.
- **An Acceptance test** (every `missedByTests` finding) — the exact regression assertion to add that would catch it.
- **A shared tag** when the finding is one of the systemic issues — append `(shared: SHARED-00X)` to the heading and link `../shared-issues.md#shared-00x`. Maintain the shared registry (see priors list — ioredis dedupe, ZodError-bundle, `super_admin`, `PUBLIC_PATHS`, CSP×MinIO, magic-byte+AV, `[TODO]` i18n) so a cross-module bug is written once and referenced everywhere.

Add a **line-number caveat** callout right after the metadata block: line numbers are as-of the run's commit and may have drifted — the **function/symbol name is the primary anchor**.

---

## Output — committed, iterable docs under `docs/qa/`

QA reports are **durable committed docs**, not scratch. They live under `docs/qa/` with a **stable per-scope path the next run OVERWRITES** (so the folder is always "current state"), plus a `history/` snapshot for the audit trail, plus machine-readable + cross-module companions:

```
docs/qa/
  README.md                       # index: latest status per module + global fix order (update it)
  shared-issues.md                # systemic findings deduped (fix once, listed per shared key)
  findings.json                   # machine-readable companion — ALL findings, stable IDs, status, acceptance tests
  modules/<module>.md             # STABLE path, overwritten each run = always current (per-module audits)
  total.md                        # STABLE path for the total audit
  history/<YYYY-MM-DD>_<scope>/QA-REPORT.md   # archived verbatim snapshot of this run
```

`<scope>` = `total` or the audited module's key (for the `forms+form-engine` combo use `form-engine`). The report's `Scope:` line must match its filename.

Recipe (per run):
1. Work in a temp scratch dir (the session scratchpad, or `docs/qa/_run-tmp/`) for raw logs/screenshots during the run.
2. Write the **current** report to its stable path — `docs/qa/total.md` (total) or `docs/qa/modules/<module>.md` (per-module) — **overwriting** the previous one. Quote evidence (command excerpts, console strings, response bodies, row counts) **inline as text**. Apply the Stage-F per-finding requirements (stable IDs, repro blocks, acceptance tests, shared tags, line caveat).
3. Write a **verbatim snapshot** of the same report to `docs/qa/history/<finish-date>_<scope>/QA-REPORT.md` (the audit trail — never overwritten).
4. **Update `docs/qa/findings.json`** — upsert this run's findings by stable ID (preserve any `status` already set to `in-progress`/`fixed`/`wontfix`; new defects get `open`). Keep the `sharedIssues` map current.
5. **Update `docs/qa/shared-issues.md`** for any systemic finding (add/extend the relevant `SHARED-00X` entry and its affected-IDs list) and **`docs/qa/README.md`** (the status row + counts for this scope, and the global fix order).
6. **Delete the scratch dir and every screenshot/raw log.** Verify no stray debug artifacts remain. Never write anything to the repo root.

`docs/qa/` is **committed** (these are the deliverable). Only true local scratch stays ignored — `docs/qa/_run-tmp/`, `.playwright-mcp/`, `dbhub.toml`, `login-state.png` (this skill ensures those are in `.gitignore`, and that `docs/qa/**` is NOT ignored). If the Playwright MCP wrote a `.playwright-mcp/` dir, delete its contents at the end. **Do not commit** — leave the updated docs in the working tree for the user to review (per the no-commit rule below).

### Report format

```markdown
# QA Audit Report — Gallium (`@ga10/web`) — <SCOPE>
<!-- <SCOPE> = "TOTAL (all modules)" or "Module: <name>" — must match the filename and the Scope: line -->

- **Scope:** Total | Per-module: <name>
- **Branch / commit:** <branch> @ <short-sha>
- **App under test:** :3650 live; DB seed state (row counts)
- **Method:** gate → discovery → interaction deep pass (N modules) → M adversarial verifiers
- **Verdict:** ✅ READY | ⚠️ READY WITH RISKS | ⛔ BLOCKED (n× P0)

> **Line-number caveat:** line numbers are as-of commit `<sha>` and may have drifted. The **function/symbol name is the primary anchor**; the line is a hint — locate by symbol.

## Gate (Stage A) — deterministic
| Check | Result | Sev |
…(typecheck/lint/db/tests/static, with the P0 root-cause spelled out)

## Summary
| Layer | P0 · High | P1 · Medium | P2 · Low |   (rows: DB / Functional / UX / UI; the header keeps the level↔band pair)
…plus a one-line totals line: **Total — High: n · Medium: n · Low: n**.

## 1. DB / ## 2. Functional / ## 3. UX / ## 4. UI
Each finding's heading shows the **stable ID + the pair**: `### [BEN-P1-001] [P1 · Medium] …` (P2 one-liners: `- **[BEN-P2-001]** [P2 · Low] …`; deep-only findings also tagged `🔬`; systemic ones append `(shared: SHARED-00X)`).
Each P0/P1 as: **What** (actual request + response/row-count), then a fenced **Repro:** block (copy-pasteable, `# expect: … → actual: …`), **Root cause**, **Impact**, **Fix**, **Verification** (CONFIRMED/severity-corrected), **Where** (`path:symbol` — symbol is the anchor), and **Acceptance test:** (`exact regression assertion`) when `missedByTests`. P2s as one-liners with `path:symbol`.

## Bugs the individual tests MISSED   (why each survived the suite)
## What was NOT tested before — now exercised
## Cross-cutting themes
## Modules covered / NOT covered
## Not run / skipped
## Recommended fix order
```

Then update the companions: `docs/qa/findings.json` (upsert by ID, preserve `status`), `docs/qa/shared-issues.md` (systemic findings), and `docs/qa/README.md` (status row + global fix order). See *Output*.

The **Verdict** is `⛔ BLOCKED` if any P0 exists, `⚠️` if only P1, else `✅`.

## Rules

- `.claude/rules/prompts-confirmation.md` — the only prompts are the **TOTAL-vs-MODULE** question (no arg) and a one-time confirm before a **destructive `db:reset`** if the DB target isn't clearly local/ephemeral. Everything else proceeds.
- **Never commit or push.** Leave findings/changes in the working tree; clean up every temp record/spec the deep agents create.
- **Every finding needs evidence** quoted inline — command excerpt, `file:line`, result-set/persisted-data proof. No evidence → hypothesis or drop it.
- **Verify before you flag** — result-set over status code, clean cookie jar over a cookie-carrying context, persisted data over response shape.
- Classify by the rubric — `500`-on-bad-input is P1, a persisted invalid payload is P0; don't inflate WARNs to P0 or bury a bypass as P2.
- **Leave the workspace clean** — one report, no screenshots/logs, dev server you started stopped, scratch deleted.

## Validation (the skill worked if…)

- The current report is at its **stable path** — `docs/qa/total.md` or `docs/qa/modules/<module>.md` (matching the report's `Scope:` line), overwriting the prior one — and a **verbatim snapshot** exists at `docs/qa/history/<finish-date>_<scope>/QA-REPORT.md`. Both are self-contained (evidence inline, no dangling file refs).
- `docs/qa/findings.json` was upserted (every finding has a **stable ID**, `status`, and — where `missedByTests` — an `acceptanceTest`; prior `status` values preserved); `docs/qa/shared-issues.md` and `docs/qa/README.md` reflect this run.
- Every P0/P1 has a copy-pasteable **Repro** block; systemic findings carry a `(shared: SHARED-00X)` tag + link.
- No screenshots/raw logs/scratch left anywhere (`docs/qa/_run-tmp/` deleted); repo root clean; `docs/qa/**` is committed (NOT git-ignored), `.playwright-mcp/`/scratch are.
- The Verdict matches the P0 count.
- The deep pass covered the intended scope (all modules for total; one module at higher depth for per-module), and the "Bugs the tests missed" + "What was not tested before" sections are populated (or explicitly state none).
- False positives were refuted in Stage E, not shipped.
