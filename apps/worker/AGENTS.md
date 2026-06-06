# AGENTS.md — apps/worker

Background-job runner and WebSocket gateway. Separate Node.js process from `apps/web`.

## Responsibilities

1. **socket.io server** — listens on port `WORKER_PORT` (default 4400). Authenticates on `connection` via `ga10_token` cookie.
2. **BullMQ consumers** — `src/jobs/*.job.ts`. One Worker per queue.
3. **Scheduler** — `toad-scheduler` runs cron-like tasks in `src/scheduler/`.

## Layout

- `src/index.ts` — bootstrap (Redis, Prisma, scheduler, jobs, ws).
- `src/redis.ts` — ioredis singleton.
- `src/prisma.ts` — Prisma client.
- `src/logger.ts` — pino.
- `src/env.ts` — Zod env.
- `src/ws/server.ts` — socket.io HTTP server + auth.
- `src/jobs/` — BullMQ Worker definitions. Import v2 lives at `src/jobs/data-import-validate.job.ts` (concurrency 1, dry-run, repeatable — produces the per-row `fieldErrors` / `validation_errors` payload for the wizard) and `src/jobs/data-import-execute.job.ts` (concurrency 2, real, streams from MinIO via `getObjectStream` — no full-file buffering, writes `entity_version_log` rows tagged with `import_batch_id` for undo). The old `contact-import-bulk.job.ts` was removed as dead code in the Import v2 cut.
- `src/scheduler/` — Periodic jobs (incl. `library-orphan-sweep` — reclaims expired multipart sessions + orphan draft library rows, design §8.4).
- `src/storage.ts` — minimal MinIO client (get / HeadObject / AbortMultipartUpload).
- `src/scan.ts` — self-contained virus-scanner adapter. **Keep in sync with `apps/web/src/server/scan/{clamav,stub,index}.ts`** — same `FileScanner` contract, no `apps/web` path alias here.

## Rules

- `.claude/rules/worker.md`
- `.claude/rules/auth-acl.md` (for socket auth)
- `.claude/rules/security.md`

## Commands

- `pnpm dev` — tsx watch on src/index.ts.
- `pnpm build && pnpm start` — production.

## Graceful shutdown

On SIGTERM:

1. Stop accepting new BullMQ jobs (close workers).
2. Wait for in-flight jobs to finish (with timeout).
3. Close socket.io.
4. Disconnect Redis & Prisma.
5. Exit.
