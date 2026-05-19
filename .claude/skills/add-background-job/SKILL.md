---
description: Add a background job (BullMQ producer + worker consumer).
---

# Add Background Job

## Inputs

- Queue name (e.g. `ocr`, `parse-document`).
- Job data shape.
- Concurrency.
- Retry policy.

## Steps

1. **Producer** in `apps/web/src/server/queues/<name>.queue.ts`:
   ```typescript
   import { Queue } from 'bullmq';
   import { redisConnection } from '@/server/redis';
   export const <name>Queue = new Queue('<name>', { connection: redisConnection });
   ```
2. **Type** in `packages/shared/src/types/jobs.ts`:
   ```typescript
   export interface <Name>JobData { ... }
   export interface <Name>JobResult { ... }
   ```
3. **Consumer** in `apps/worker/src/jobs/<name>.job.ts` from `_templates/worker-job.template.ts`.
4. **Register** in `apps/worker/src/index.ts` (import to start the worker).
5. **Emit progress** via `apps/worker/src/ws/server.ts` (`io.to('user:<id>').emit('job:progress', ...)`).
6. **Final emit** `job:done` or `job:failed`.
7. **Route Handler** that enqueues:
   ```typescript
   const job = await <name>Queue.add('run', data, { attempts: 3 });
   return json({ jobId: job.id });
   ```
8. **Client hook** `useBackgroundJob(jobId)` subscribes to socket events.
9. **Tests**: unit (job function), integration (enqueue → consume → result).

## Rules

- `worker.md`
- `server-layer.md`
- `security.md`

## Validation

- Job runs in worker, logs visible.
- Progress streams to UI.
- Retries on transient failure.
- Graceful shutdown drains.
