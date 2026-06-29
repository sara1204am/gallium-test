# AGENTS.md — apps/worker

Background-job runner and WebSocket gateway. Separate Node.js process from `apps/web`. Runs one Express HTTP server that hosts: `/health`, the Bull Board UI at `/admin/queues`, the runtime MCP SSE endpoint (`/mcp` + `/mcp/messages`), and the raw-`ws` WebSocket server.

## Responsibilities

1. **WebSocket gateway** — raw `ws` `WebSocketServer` (NOT socket.io) attached to the HTTP server at path `WS_PATH` on port `WORKER_PORT` (default 4400). Auth on upgrade via the `ga10_token` cookie (staff audience). Wire format `{ event, payload }`; targeted delivery via hub channels `user:<id>` / `office:<id>`.
2. **BullMQ consumers** — `src/jobs/*.job.ts`. One `Worker` per queue, each exporting a `*Worker` instance imported and closed by `src/index.ts`.
3. **Scheduler** — `toad-scheduler` runs cron-like tasks in `src/scheduler/`, each gated by a `SCHEDULER_*_ENABLED` env flag.
4. **Runtime MCP** — `src/mcp-runtime.ts` (`mountMcp`) wires `@ga10/mcp-runtime` into Express with the worker's own LLM/embedding adapters.
5. **Broadcast channels** — `src/channels/*` (theme / signature / catalog) push catalog/theme changes over the hub; initialized at boot.

## Layout

- `src/index.ts` — bootstrap (Express, ws server, scheduler, all job workers, MCP, channels, graceful shutdown).
- `src/redis.ts` — ioredis singleton.
- `src/prisma.ts` — Prisma client.
- `src/logger.ts` — pino.
- `src/env.ts` — Zod env (worker port, WS path, Redis/DB, JWT secrets, SMTP, MinIO, AI keys, helpdesk provider, `SCHEDULER_*` / `QUEUE_*` flags).
- `src/ws/` — `connection.ts` (upgrade + auth via `parse-cookie.ts` + `verify-token.ts`), `hub.ts` (channel registry + emit), `channels/`.
- `src/jobs/` — BullMQ Worker definitions (one `*.job.ts` per queue). Import v2: `data-import-validate.job.ts` (concurrency 1, dry-run, repeatable — produces the per-row `fieldErrors` / `validation_errors` payload for the wizard) and `data-import-execute.job.ts` (concurrency 2, real, streams from MinIO — no full-file buffering, writes `entity_version_log` rows tagged with `import_batch_id` for undo).
- `src/scheduler/` — Periodic jobs (incl. `library-orphan-sweep` — reclaims expired multipart sessions + orphan draft library rows, design §8.4).
- `src/channels/` — hub-broadcast initializers (theme / signature / catalog).
- `src/ai/` — LLM / embedding / Langfuse clients used by AI jobs and the MCP adapters.
- `src/adapters/helpdesk/` — pluggable helpdesk provider (freshdesk / zendesk / null), selected by `HELPDESK_PROVIDER`.
- `src/reports/` + `src/templates/` — report settings + HTML email templates.
- `src/bull-board.ts` — Bull Board Express router (`/admin/queues`).
- `src/mcp-runtime.ts` — `mountMcp(app)` host wiring for `@ga10/mcp-runtime`.
- `src/chromium.ts` — shared Puppeteer browser (PDF rendering); torn down on shutdown.
- `src/storage.ts` — minimal MinIO/S3 client (get / HeadObject / AbortMultipartUpload).
- `src/scan.ts` — self-contained virus-scanner adapter. **Keep in sync with `apps/web/src/server/scan/{clamav,stub,index}.ts`** — same `FileScanner` contract, no `apps/web` path alias here.

## Rules

- `.claude/rules/worker.md`
- `.claude/rules/auth-acl.md` (for socket auth)
- `.claude/rules/security.md`

## Commands

- `pnpm dev` — `tsx` on `src/index.ts` (`dev:turbo` adds `tsx watch`).
- `pnpm build` — `tsc`; `pnpm start` runs via `tsx`.
- `pnpm test` / `pnpm test:coverage` — vitest.

## Graceful shutdown

On SIGTERM:

1. Stop accepting new BullMQ jobs (close workers).
2. Wait for in-flight jobs to finish (with timeout).
3. Close the `ws` gateway (`wss.close()`).
4. Disconnect Redis & Prisma.
5. Exit.
