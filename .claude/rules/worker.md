---
paths:
  - "apps/worker/src/**/*.ts"
  - "apps/web/src/server/queues/**/*.ts"
---

# Worker Rules

## When to Use the Worker (vs inline in Route Handler)

Use the worker when:
- Job takes >2 seconds.
- Job uses heavy CPU (OCR, Whisper, image processing).
- Job needs to retry on failure.
- Job is scheduled (cron-like).
- Job emits progress to the user (long-running).

Do NOT use the worker for:
- Simple CRUD.
- Synchronous validation.
- Anything <500ms.

## Producer (in `apps/web/src/server/queues/`)

```typescript
// apps/web/src/server/queues/ocr.queue.ts
import { Queue } from 'bullmq';
import { redisConnection } from '@/server/redis';
export const ocrQueue = new Queue('ocr', { connection: redisConnection });

// Route Handler
const job = await ocrQueue.add('parse-pdf', { fileKey, userId });
return json({ jobId: job.id });
```

## Consumer (in `apps/worker/src/jobs/`)

```typescript
// apps/worker/src/jobs/ocr.job.ts
import { Worker } from 'bullmq';
import { redisConnection } from '../redis';
import { hub } from '../ws/hub';

new Worker('ocr', async (job) => {
  const { fileKey, userId } = job.data;
  await job.updateProgress(10);
  // ... do work
  await job.updateProgress(100);
  hub.emit(`user:${userId}`, 'job:done', { jobId: job.id, result });
}, { connection: redisConnection, concurrency: 2 });
```

The hub wraps the raw `ws` `WebSocketServer` from `apps/worker/src/index.ts` and
serializes each emit as `{ event, payload }` to match the legacy wire format.

## Concurrency

- Default 2 per worker job type. Tune per resource cost.
- Total worker concurrency must not exceed Redis or DB limits.

## Retries

- Default: 3 attempts, exponential backoff starting at 1s.
- Set per-job in `Queue.add(... { attempts: 5, backoff: { type: 'exponential', delay: 1000 } })`.

## Graceful Shutdown

```typescript
process.on('SIGTERM', async () => {
  await Promise.all(workers.map((w) => w.close()));
  wss.close();
  process.exit(0);
});
```

## Scheduler

- `toad-scheduler` in `apps/worker/src/scheduler/`.
- Cron-like jobs (cleanup, retention, periodic sync).
- Each job in its own file.

## WebSocket Events

- Transport is raw `ws` (NOT socket.io). Wire format: `{ event: string, payload: unknown }` JSON, matching legacy `@fastify/websocket`.
- Auth on upgrade: read `zn45_token` cookie from the upgrade request headers, verify JWT, attach `userId`/`officeId` to the socket. Reject (close with 4401) if invalid.
- Targeted delivery uses hub channels `user:<id>` and `office:<id>` (the hub indexes sockets by subscribed channel — raw `ws` has no built-in rooms).
- Type events with `packages/shared/src/types/ws-events.ts`.

## NEVER

- Never block the BullMQ event loop (avoid sync CPU work; use worker threads if heavy).
- Never store sensitive data in `job.data` unencrypted.
- Never share Prisma client between web and worker (each process has its own).
