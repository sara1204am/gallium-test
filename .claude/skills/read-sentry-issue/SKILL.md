---
name: read-sentry-issue
description: Triage a Sentry issue with full project-stack context (Next.js 15 App Router + React 19 + Prisma 6 + worker + raw `ws`). Project-specific because it knows where to look in this monorepo for the stack frames (`apps/web/src/app/`, `apps/web/src/server/`, `apps/web/src/components/`, `apps/worker/src/`), what counts as a likely root cause (casbin policy reload, OCR job retries, WS reconnection storms), and the PII policy (beneficiary names must never appear in the report). Use when an issue is reported as "check Sentry" or after a deploy spike.
---

# Read Sentry Issue

Pull a Sentry issue, correlate the stack frames with the codebase, and produce a one-page triage report. Read-only — never proposes an auto-fix; the human decides.

## When to Use

- A deploy caused a spike in `error` events on the Sentry dashboard.
- A user reported a bug with a Sentry URL and you want the full context.
- "We see N events per minute — is this a regression?"

## Inputs

- A Sentry `issueId` (numeric) or full URL.
- A Sentry auth token with `event:read` scope, in env as `SENTRY_AUTH_TOKEN`.
- Optional: Sentry org slug + project slug (default `ga10` / `ga10-web` and `ga10` / `ga10-worker`).

## Output

A markdown report with:
- Issue summary (title, first/last seen, event count, user count, environment).
- Top 3 events with stack traces, mapped to `apps/web/src/...:line` or `apps/worker/src/...:line`.
- Root-cause hypothesis (one paragraph, ranked: most likely → least likely).
- 3 candidate fixes ranked by effort × impact (each one a 1–2 sentence sketch).
- Links to related code, related past issues, related ADRs.

## Workflow

1. **Fetch the issue** — choose one:
   - REST API: `curl -H "Authorization: Bearer $SENTRY_AUTH_TOKEN" "https://sentry.io/api/0/issues/<id>/"` → title, counts, first/last seen.
   - CLI: `sentry-cli issues info <id>` (if installed and authed).
2. **Fetch the top 3 events** — `curl -H "Authorization: Bearer $SENTRY_AUTH_TOKEN" "https://sentry.io/api/0/issues/<id>/events/?limit=3"`. Pick one representative event per distinct stack signature (rarely all three are identical).
3. **For each stack frame** — open the file at the reported line and read 5 lines before + 20 lines after. Use the line:column Sentry gives, not the inlined minified symbol. For Next.js errors in production, the line may be inside `.next/server/chunks/...`; map back via the source map (Sentry does this automatically when configured — verify the project's `next.config.js` has `productionBrowserSourceMaps: true` for browser frames).
4. **Identify the layer**:
   - `apps/web/src/app/...` → route handler or RSC page.
   - `apps/web/src/server/services/...` → business logic.
   - `apps/web/src/server/http/...` → middleware (auth, CSRF, rate limit).
   - `apps/web/src/components/...` → client component.
   - `apps/worker/src/...` → background job or WS handler.
5. **Cross-reference** — search for related code:
   - Tests covering the failing path: `apps/web/src/server/services/<name>/__tests__/` or co-located `*.test.ts`.
   - ADRs that may have decided the current behavior: `docs/adr/0*<relevant-keyword>*.md`.
   - Recent changes: `git log --oneline -10 -- <failing-file>` — first bad commit is gold.
6. **Redact PII** before printing the report: strip beneficiary names, emails, phone numbers, document titles. Replace with `<beneficiary-id>` / `<email>` / `<phone>`. Do not let raw beneficiary data leave the triage step.
7. **Write the report** to `tmp/sentry-<id>.md` and present the top half in chat.

## Project Conventions

- **Do NOT auto-fix.** The skill ends at the report. The user picks a fix and runs the appropriate skill (`add-prisma-migration`, `add-api-endpoint`, etc.).
- **PII is sacred.** Beneficiary data, document contents, and message bodies are sensitive. If the stack frame references a `getBeneficiary(id)` call, do not paste the resulting name — even in the report. Use the ID.
- **Common culprits, in order of frequency** — schema drift (Prisma `relationLoadStrategy` mismatch), casbin policy reload race, WS reconnect storm after Redis blip, OCR job retrying forever on a corrupt MinIO object. Keep these in mind when triaging.
- **Environment matters** — `production` events take priority; `staging` is informational unless the count is high.
- **Release-bound regressions** — compare `firstSeen` against the latest `deploy.yml` run timestamp. If they match, point at the PR.

## Anti-Patterns

- ❌ Pasting the full event JSON into chat — it almost always contains PII.
- ❌ Speculating without reading the file at the reported line.
- ❌ "Just add a try/catch" — that's a workaround, not a triage.
- ❌ Fixing the bug in the same turn. The skill is read-only by contract.

## Reference

- Sentry API: https://docs.sentry.io/api/events/
- Project stack: `AGENTS.md` (root) — "Tech Stack" + "Topology"
- ADR index: `docs/project-intelligence/adr-index.md`
- CI/CD pipeline: `docs/project-intelligence/ci-cd.md`
