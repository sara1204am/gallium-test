# AGENTS.md — apps/worker/src/scheduler

Periodic / cron tasks run inside the worker process by [`toad-scheduler`](https://github.com/kibertoad/toad-scheduler). Parent: [`../../AGENTS.md`](../../AGENTS.md) (responsibility #3). Each task lives in its own file, is registered in [`../index.ts`](../index.ts), and is **off by default** — gated by a per-task `SCHEDULER_*_ENABLED` env flag (all default `false`).

## Purpose

Run cleanup / lifecycle / digest / detection work on a fixed schedule, separate from BullMQ on-demand jobs (`../jobs/`). Some tasks do the work directly against Prisma; others only *enqueue* a BullMQ job and let a `../jobs/*` worker do the heavy lifting.

## What lives here

14 task modules. Each exports a single `*Job` (a `SimpleIntervalJob` or `CronJob`) consumed by `index.ts`. Naming is inconsistent: most are `<name>.ts`, three are `<name>.scheduler.ts`.

## Entry points

- **Registration:** [`../index.ts`](../index.ts) (`const scheduler = new ToadScheduler()`, lines ~102–116). Each task is added only when its flag is true: `if (env.SCHEDULER_X_ENABLED) scheduler.addSimpleIntervalJob(xJob)` / `.addCronJob(...)`.
- **Shutdown:** `scheduler.stop()` is called first in the SIGTERM handler.
- **Flag definitions + defaults:** [`../env.ts`](../env.ts) (`SCHEDULER_*_ENABLED`, each `z.union(['true','false']).default('false')`).

### How it boots

1. `index.ts` imports every `*Job` from this directory plus the BullMQ workers.
2. A single shared `ToadScheduler` instance is created once.
3. Fourteen guarded `if (env.SCHEDULER_..._ENABLED)` lines add each job. A `false` flag means the job is **never registered** — it does not run idle, it simply does not exist for that process.
4. `httpServer.listen(...)` starts; the scheduler is already ticking by then.
5. On SIGTERM the handler calls `scheduler.stop()` before closing workers/Redis/Prisma, so no new task fires mid-shutdown.

There is no global toad-scheduler config (no shared interval pool, no timezone default); each `CronJob` carries its own `timezone: 'UTC'`. The scheduler runs in the same process/event loop as the WebSocket gateway and BullMQ workers, so a task that blocks the loop blocks everything (see `.claude/rules/worker.md` "NEVER block the event loop").

## Runbook

`SimpleIntervalJob` intervals drift from worker boot (not wall-clock). `CronJob` pins to wall-clock UTC. None use `runImmediately` except `refresh-views`. Default for every flag is **`false`** (disabled).

| Task | Schedule | Env flag (default false) | What it does | Failure mode |
|------|----------|--------------------------|--------------|--------------|
| `library-expiry` | every 1h | `SCHEDULER_LIBRARY_EXPIRY_ENABLED` | Archives `library` rows (`published`, past `expiresAt`) → `status='archived'`. | Silent (catch → `logger.error`). |
| `consent-expiry` | every 1h | `SCHEDULER_CONSENT_EXPIRY_ENABLED` | Deactivates `consent_agreement` rows past `expiresAt` (`isActive=false`). No notifications (by design). | Silent (catch → `logger.error`). |
| `library-orphan-sweep` | every 6h | `SCHEDULER_LIBRARY_ORPHAN_SWEEP_ENABLED` | Reclaims expired `library_upload_session` (aborts S3 multipart) + soft-deletes orphan draft `library` rows whose object never landed (48h grace). Design §8.4. | Silent, per-item (`logger.error/warn`); missing S3 object tolerated. |
| `retention` | every 24h | `SCHEDULER_RETENTION_ENABLED` | DB-driven prune: deletes rows older than each enabled `retention_policy` (whitelisted models only), writes `retention_audit_log`. Also prunes `generatedReport` + stored files per report settings `retentionDays` (0 = keep). | Silent, per-policy (`logger.error/warn`); unsupported model skipped. |
| `refresh-views` | every 15m, **runImmediately** | `SCHEDULER_REFRESH_VIEWS_ENABLED` | `REFRESH MATERIALIZED VIEW CONCURRENTLY` for `mv_beneficiary_stats`, `mv_office_load`, `mv_report_run_stats`. | Silent, per-view (`logger.error`). |
| `ai-spike-detect` | every 1h | `SCHEDULER_AI_SPIKE_DETECT_ENABLED` | Per-office AI spend: current hour vs 7-day p50 baseline from `ai_prompt_log`; logs WARN when ratio ≥ 10×. COST_BUDGETS.md Tier 2. | **Log-only alert** (`logger.warn`); query errors silent (`logger.error`). |
| `ai-eval-nightly` | every 24h | `SCHEDULER_AI_EVAL_NIGHTLY_ENABLED` | Enqueues one `ai-eval` BullMQ job (runs eval cases, writes `ai_eval` for the CI ≥95% gate). Drifts from boot. | Silent (catch → `logger.error`). |
| `log-insights-nightly` | cron `0 3 * * *` UTC | `SCHEDULER_LOG_INSIGHTS_NIGHTLY_ENABLED` | Runs `runLogInsightsAnalysis()` (`../jobs/log-insights.job`) pinned to 03:00 UTC. | Silent (`AsyncTask` error handler → `logger.warn`). |
| `broadcast-reaper` | every 5m | `SCHEDULER_BROADCAST_REAPER_ENABLED` | Finalizes `broadcasting` rows stuck `running` with no progress for 15m → `failed`; marks pending recipients failed; publishes terminal SSE via Redis `broadcast:<id>`. Safe in any env. | Silent, per-broadcast (`logger.error/warn`). |
| `bug-report-digest` | cron `0 9 * * 1` UTC (override `BUG_REPORT_DIGEST_CRON`) | `SCHEDULER_BUG_REPORT_DIGEST_ENABLED` | Weekly digest via `runBugReportDigest()` (`../jobs/bug-report-digest.job`), Mondays 09:00 UTC. | Silent (`AsyncTask` error handler → `logger.warn`). |
| `alert-scheduled` | every 1m | `SCHEDULER_ALERT_SCHEDULED_ENABLED` | Dispatches due scheduled alerts via `runScheduledAlerts()` (`../jobs/alert-scheduled.job`). | Silent (catch → `logger.warn`). |
| `pivot-sweep` | every 5m | `SCHEDULER_PIVOT_SWEEP_ENABLED` | Refreshes stale form-pivot matviews: `form_pivot_meta` rows `pending`, or `failed` + older than 5m; `REFRESH MATERIALIZED VIEW CONCURRENTLY` (view name regex-validated). | Silent, per-view (`logger.error`); bad view name skipped (`logger.warn`). |
| `portal-anonymizer` | every 24h | `SCHEDULER_PORTAL_ANONYMIZER_ENABLED` | Enqueues a `portal-anonymizer` BullMQ `sweep` job (the `../jobs/portal-account-anonymizer.job` worker does the redaction). | Silent (catch → `logger.error`). |
| `portal-form-due-notify` | every 6h | `SCHEDULER_PORTAL_FORM_DUE_NOTIFY_ENABLED` | Notifies portal users of forms coming due via `runPortalFormDueNotify()` (`../jobs/portal-form-due-notify.job`). | Silent (catch → `logger.error`). |

### Notes on schedule vs flag

- `SimpleIntervalJob` intervals (`{ hours: N }` / `{ minutes: N }`) count from worker boot, so two "every 24h" tasks (`retention`, `ai-eval-nightly`, `portal-anonymizer`) all fire roughly together at start+24h, not at any fixed clock time. Only `log-insights-nightly` (03:00) and `bug-report-digest` (Mon 09:00) hit a wall-clock time.
- Only `refresh-views` sets `runImmediately: true` — it refreshes the materialized views once at boot, then every 15m. All other tasks wait one full interval before their first run.
- Three tasks only **enqueue** a BullMQ job and return immediately (`ai-eval-nightly` → `ai-eval`, `portal-anonymizer` → `portal-anonymizer`, plus the report-style digests that call into `../jobs/*`). The real work, retries, and dead-letter behaviour live in the consumer, not here.

## Dependencies

- `toad-scheduler` — `ToadScheduler`, `SimpleIntervalJob` / `CronJob`, `Task` (sync) / `AsyncTask` (async + error handler).
- [`../prisma`](../prisma.ts) — direct DB access (worker has its own client; no `apps/web` alias here).
- [`../redis`](../redis.ts) — for tasks that publish (`broadcast-reaper`) or enqueue BullMQ jobs (`ai-eval-nightly`, `portal-anonymizer`).
- [`../storage`](../storage.ts) — S3/MinIO (`library-orphan-sweep`, `retention`).
- [`../logger`](../logger.ts) — pino; the only failure channel for these tasks.
- `bullmq` `Queue` — producer-side, for the enqueue-only tasks.

## Conventions

- One task per file, exporting one `*Job`. Wrap all work in try/catch and log via `logger` — a throwing task must never crash the scheduler.
- Gate **registration** (in `index.ts`), not the work — a disabled task is simply never added.
- Cron / wall-clock-pinned runs use `CronJob` with `timezone: 'UTC'`; everything else is interval-based and drifts from boot.
- Enqueue-only tasks (`ai-eval-nightly`, `portal-anonymizer`) keep the heavy logic in `../jobs/*` so it gets BullMQ retries; the scheduler just triggers.
- Raw-SQL matview refreshes validate the view name (`pivot-sweep` regex) since it is interpolated into `$executeRawUnsafe`.

## Don't

- Don't add a task without its `SCHEDULER_*_ENABLED` flag in `../env.ts` (default `false`) and a guarded `addX...Job(...)` line in `../index.ts`.
- Don't let a task throw — these tasks have **no alerting**; failure is log-only. Anything that must page lives elsewhere.
- Don't import from `apps/web`; talk to Prisma/Redis/storage directly like the sibling tasks.
- Don't assume a task ran "today at HH:MM" unless it's a `CronJob` — interval jobs drift.
- Don't store unencrypted sensitive data in any enqueued `job.data` (`.claude/rules/worker.md`).

## Operating

- **Enabling a task in an env:** set its `SCHEDULER_*_ENABLED=true` in the worker's environment, then restart the worker (flags are read once at boot via the Zod schema). There is no hot-reload.
- **Safe-anywhere tasks:** `broadcast-reaper` is explicitly documented as safe to enable in any environment; `refresh-views` / `pivot-sweep` are read-mostly matview refreshes. `retention`, `consent-expiry`, and `library-orphan-sweep` **delete or soft-delete data** — enable deliberately and verify the relevant `retention_policy` rows / report settings first.
- **Observability:** these tasks have no metrics and no paging. Their only signal is the worker's pino log. To confirm a task ran, grep the worker logs for its task name (e.g. `library-orphan-sweep:`); a successful no-op run logs nothing (most tasks only log when they actually changed something).
- **One disabled flag never breaks another task** — registration is independent per `if`.

## Related

- Parent runbook: [`../../AGENTS.md`](../../AGENTS.md).
- BullMQ consumers triggered/used by these tasks: [`../jobs/`](../jobs).
- Env schema + defaults: [`../env.ts`](../env.ts).
- Rules: `.claude/rules/worker.md` (Scheduler section), `.claude/rules/security.md`.
