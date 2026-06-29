# AGENTS.md — apps/web/src/server/queues

**SERVER-ONLY** — never imported from a `'use client'` file. BullMQ producers only.

> The producer side of every background job. Each file constructs a BullMQ
> `Queue` (on `bullmqConnection` from `../redis`) and exports `enqueue*` helpers.
> The matching **consumers live in `apps/worker/src/jobs/`** — never here.

## Pattern

```ts
export const fooQueue = new Queue<FooJobData>('foo', {
  connection: bullmqConnection.connection,
  defaultJobOptions: { attempts: 3, backoff: { type: 'exponential', delay: 2000 }, … },
});
export async function enqueueFoo(data: FooJobData) { return fooQueue.add('foo', data, { jobId }); }
```

Use a deterministic `jobId` for idempotent retries (see
`translation-ai.queue.ts → enqueuePostPublishSync`). Multi-kind queues dispatch
by `job.data.kind` (see `translation-ai.queue.ts`).

## Critical files (grouped by domain)

- **Core infra** — `email.queue.ts`, `notification.queue.ts`,
  `push-fanout.queue.ts`, `system-settings.queue.ts`,
  `sync-telemetry-cleanup.producer.ts` (scheduled retention cleanup),
  `entity-audit.queue.ts`. `monitored.ts` lists `MONITORED_QUEUES` (the queues
  surfaced in the admin queue dashboard — not a producer).
- **AI / embeddings** — `agent.queue.ts`, `translation-ai.queue.ts` (multi-kind),
  `contact-embed.queue.ts`, `contact-enrich.queue.ts`,
  `contact-smart-tag.queue.ts`, `contact-followup-score.queue.ts`,
  `embed-beneficiary.queue.ts`, `embed-library.queue.ts`,
  `embed-dms-chunk.queue.ts`, `embed-search.queue.ts`.
- **Documents / media** — `ocr.queue.ts`, `parse-doc.queue.ts`,
  `whisper.queue.ts`, `dms-scan.queue.ts`, `library-scan.queue.ts`.
- **Data import** — `data-import-validate.queue.ts`,
  `data-import-execute.queue.ts`.
- **Form engine** — `form-engine-analyze.queue.ts`,
  `form-engine-translate.queue.ts`, `form-engine-export.queue.ts`,
  `form-engine-pivot-refresh.queue.ts`.
- **Reports** — `report-generate.queue.ts` (PDF/DOCX render),
  `report-broadcast.queue.ts`, `report-subscription.queue.ts` (scheduled runs),
  `report-docx-import.queue.ts` (LibreOffice DOCX→PDF for AI import).
- **Bug reports / helpdesk** — `bug-report-ai.queue.ts`,
  `bug-report-pdf.queue.ts`, `bug-report-analytics.queue.ts`,
  `helpdesk.queue.ts`.
- **Alerts / anonymizer / portal** — `standalone-alert.queue.ts`,
  `anonymizer.queue.ts`, `portal-anonymizer.queue.ts`,
  `portal-data-export.queue.ts`.

## Talks to

Redis (BullMQ). No Prisma, no HTTP — producers only enqueue.

## Read first

- `.claude/rules/worker.md`
