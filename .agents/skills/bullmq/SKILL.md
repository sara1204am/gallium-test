---
name: bullmq
description: BullMQ v5 background jobs for Node.js 22 in apps/worker. Use when adding a background job (OCR, Whisper, parse-document, anonymize, mail, scheduled task), defining a Queue/Worker pair, configuring retries/backoff/concurrency/rate-limit, wiring @bull-board for the dashboard, or running delayed/recurring jobs. Covers the ioredis 5.10.1 connection the project pins.
license: MIT
metadata:
  author: taskforcesh
  version: "5.0"
---

# BullMQ v5

Background jobs in `apps/worker` over Redis. The project uses `bullmq@5.34.0` + `@bull-board/express`.

## Topology

- **Producers**: in `apps/web` (or worker) — call `queue.add(name, data, opts)`.
- **Workers**: in `apps/worker` — `new Worker(name, processor, connection)`.
- **Schedulers**: in `apps/worker` — `QueueScheduler` for delayed jobs.
- **Dashboard**: `@bull-board/express` mounted on the worker.

## Add a New Job (canonical pattern)

```ts
// apps/worker/src/jobs/parse-document.job.ts
import { Job } from 'bullmq'
import { parseDocument } from '../services/parse-document'

export interface ParseDocumentData { documentId: string; userId: string }

export async function parseDocumentProcessor(job: Job<ParseDocumentData>) {
  await job.updateProgress(0)
  const doc = await job.data.documentId // typed via Job<Data>
  const result = await parseDocument(doc, (p) => job.updateProgress(p))
  return { resultId: result.id, pages: result.pages }
}
```

Wire to a worker:

```ts
// apps/worker/src/queues.ts
import { Worker, Queue } from 'bullmq'
import IORedis from 'ioredis'
import { parseDocumentProcessor } from './jobs/parse-document.job'

const connection = new IORedis(process.env.REDIS_URL!, { maxRetriesPerRequest: null })

export const parseDocumentQueue = new Queue<ParseDocumentData>('parse-document', { connection })
new Worker<ParseDocumentData>('parse-document', parseDocumentProcessor, {
  connection,
  concurrency: 4,
  limiter: { max: 10, duration: 1000 }, // 10 jobs/sec
})
```

Enqueue from `apps/web`:

```ts
await parseDocumentQueue.add('run', { documentId, userId }, {
  attempts: 3,
  backoff: { type: 'exponential', delay: 2000 },
  removeOnComplete: { age: 3600, count: 1000 },
  removeOnFail: { age: 86400 },
})
```

## Scheduled Jobs

Two options:

1. **Inside BullMQ** (delayed jobs): `await queue.add(name, data, { delay: ms })` — survives restart.
2. **Toad-scheduler** (cron-style): in `apps/worker`, see `src/scheduler.ts`. Use for fixed cron.

## Dashboard

```ts
// apps/worker/src/server.ts
import { createBullBoard } from '@bull-board/api'
import { BullMQAdapter } from '@bull-board/api/bullMQAdapter'
import { ExpressAdapter } from '@bull-board/express'
import { parseDocumentQueue, ocrQueue, whisperQueue } from './queues'

const serverAdapter = new ExpressAdapter()
createBullBoard({
  queues: [new BullMQAdapter(parseDocumentQueue), new BullMQAdapter(ocrQueue), new BullMQAdapter(whisperQueue)],
  serverAdapter,
})
serverAdapter.setBasePath('/admin/queues')
app.use('/admin/queues', serverAdapter.getRouter())
```

## Anti-Patterns

1. **Different `maxRetriesPerRequest` between producer and worker** → causes stalled job loops. Always `null` on workers (BullMQ requirement).
2. **Long-running sync code** in the processor — wrap in async, yield with `await job.updateProgress(0)` periodically.
3. **Mutating `job.data`** — BullMQ re-serializes on every update; return result instead.
4. **Job payloads with class instances** — JSON-serializable only. Send IDs and re-fetch in the worker.
5. **No DLQ strategy** — always `removeOnFail: { age: 86400 }` to inspect failed jobs.

## Existing Job Types (for reference)

- `ocr` — Tesseract.js + ClamAV
- `whisper` — audio transcription
- `parse-document` — pdf-parse / mammoth / exceljs
- `anonymize` — PII redaction (GDPR)
- `mail` — nodemailer queue
- `push` — web-push

When adding a new job, follow the same shape: `apps/worker/src/jobs/<name>.job.ts` + register in `queues.ts` + add to `bull-board` adapter list.

## Reference

- https://docs.bullmq.io
- https://docs.bullmq.io/guide/workers (concurrency, stalled, graceful shutdown)
- Project: `apps/worker/src/queues.ts`, `apps/worker/src/jobs/`
