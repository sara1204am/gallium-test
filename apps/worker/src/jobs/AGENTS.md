# AGENTS.md — apps/worker/src/jobs

BullMQ consumer definitions. ~51 active `Worker` instances (one per queue) plus
their co-located unit tests and a handful of shared helpers. ~103 files total.

Parent: [`apps/worker/AGENTS.md`](../../AGENTS.md) — process bootstrap, ws gateway,
scheduler, MCP, env. This file documents only the job consumers.

## Purpose

Each `*.job.ts` exports a single `Worker` bound to one Redis-backed queue. The
producer side (`Queue` singletons + `Queue.add(...)`) lives in
`apps/web/src/server/queues/`; this directory is consumer-only. Workers report
progress and results to the user over the ws `hub` (`user:<id>` / `office:<id>`).

## Entry points

- **`../index.ts`** — the authoritative list of active workers. It imports every
  `*Worker`, and `shutdown()` calls `.close()` on each. A worker not imported
  there does NOT run, even if the file exists.
- **`apps/web/src/server/queues/monitored.ts`** (`MONITORED_QUEUES`) — the 12
  queues surfaced on the Bull Board at `/admin/queues`. AI/embedding batch and
  scheduler-internal queues are deliberately out of scope there.

## Conventions

- **Naming:** one file per queue, `[domain]-[subdomain].job.ts`, exporting
  `[camelName]Worker`. The queue-name string passed to `new Worker(...)` is the
  contract with the producer — it must match the producer's `new Queue('name')`.
- **Co-located tests:** every job has a sibling `*.job.test.ts` (vitest). Some
  heavy jobs split logic into a testable processor/helper + a thin worker shell
  (e.g. `report-docx-import.job.ts` wraps `report-docx-import.processor.ts`).
- **Concurrency** is set per worker (4th `Worker` arg); values below are read
  from source. **Retries/backoff** are mostly set queue-side via
  `defaultJobOptions` (default per `.claude/rules/worker.md`: 3 attempts,
  exponential from 1s) — `helpdesk.job.ts` reads `job.opts.attempts` rather than
  setting its own.
- **Non-queue helpers** (no `Worker`): `delivery.ts` (HMAC-signed, SSRF-guarded
  webhook sender shared by report jobs), `libreoffice.ts` (DOCX→PDF via headless
  LibreOffice), `cron-next.ts` (TZ-aware next-fire calc for subscriptions),
  `sign-report-pki.ts` (in-process PDF PKI signing), `report-render-dedup.ts`
  (dedup identical broadcast renders), `report-docx-renderer.ts`,
  `report-docx-import.processor.ts`, `fe-analyze.prompt.ts`,
  `fe-translate-schema.prompt.ts`.
- Scheduler-triggered queues (e.g. `standalone-alert`, `log-insights`) keep their
  consumer here but their producers live in `../scheduler/`.

## Queue registry

Grouped by domain. Queue name | job file | purpose | concurrency.

### Comms / notifications
| queue | file | purpose | conc |
|---|---|---|---|
| `notification` | notification.job.ts | in-app notification fan-out over ws hub | 5 |
| `email` | email.job.ts | SMTP / templated email delivery | 2 |
| `push-fanout` | push-fanout.job.ts | web-push fan-out to subscribed devices | 4 |
| `helpdesk` | helpdesk.job.ts | sync to helpdesk provider (freshdesk/zendesk/null) | 3 |

### Documents — scan / OCR / parse
| queue | file | purpose | conc |
|---|---|---|---|
| `dms-scan` | dms-scan.job.ts | antivirus scan of DMS uploads | 3 |
| `library-scan` | library-scan.job.ts | antivirus scan of library uploads | 3 |
| `ocr` | ocr.job.ts | Tesseract OCR → text in MinIO | 1 |
| `whisper` | whisper.job.ts | OpenAI Whisper audio transcription | 1 |
| `parse-document` | parse-doc.job.ts | extract structured JSON from PDF/DOCX/XLSX | 2 |

### AI / embeddings
| queue | file | purpose | conc |
|---|---|---|---|
| `embed-beneficiary` | embed-beneficiary.job.ts | embed beneficiary records for RAG | 5 |
| `embed-dms-chunk` | embed-dms-chunk.job.ts | chunk + embed DMS document text | 2 |
| `embed-search` | embed-search.job.ts | embed search corpus (search freshness) | 5 |
| `embed-library` | embed-library.job.ts | chunk + embed library content | 2 |
| `agent` | agent.job.ts | multi-step LLM agent task loop | 3 |
| `ai-eval` | ai-eval.job.ts | AI output evaluation runs | 1 |
| `translation-ai` | translation-ai.job.ts | AI bulk translation / publish-sync | 2 |

### Entity management / anonymize / import
| queue | file | purpose | conc |
|---|---|---|---|
| `entity-audit` | entity-audit.job.ts | write entity audit-log rows | 10 |
| `anonymizer` | anonymizer.job.ts | GDPR PII redaction of a document | 1 |
| `data-import-validate` | data-import-validate.job.ts | dry-run import validation, per-row errors | 1 |
| `data-import-execute` | data-import-execute.job.ts | real import, streamed from MinIO, undo log | 2 |
| `standalone-alert` | standalone-alert.job.ts | evaluate a standalone-form alert response | 3 |

### Forms engine
| queue | file | purpose | conc |
|---|---|---|---|
| `form-engine-analyze` | form-engine-analyze.job.ts | AI analyze an uploaded form → schema draft | 1 |
| `form-engine-translate` | form-engine-translate.job.ts | AI translate a workbench form schema | 2 |
| `form-engine-pivot-refresh` | form-engine-pivot-refresh.job.ts | refresh form pivot/aggregate data | 1 |
| `form-engine-export` | form-engine-export.job.ts | export form responses | 1 |

### Contacts / CRM
| queue | file | purpose | conc |
|---|---|---|---|
| `contact-followup-score` | contact-followup-score.job.ts | score contacts for follow-up | 10 |
| `contact-smart-tag` | contact-smart-tag.job.ts | AI smart-tagging of contacts | 5 |
| `contact-embed` | contact-embed.job.ts | embed contacts for similarity | 5 |
| `contact-enrich` | contact-enrich.job.ts | enrich contact records | 5 |

### Reporting
| queue | file | purpose | conc |
|---|---|---|---|
| `report-generate` | report-generate.job.ts | render a single report (PDF via Chromium) | 2 |
| `report-subscription` | report-subscription.job.ts | scheduled subscription renders + delivery | 2 |
| `report-broadcast` | report-broadcast.job.ts | per-recipient broadcast render + delivery | 3 |
| `report-docx-import` | report-docx-import.job.ts | DOCX→PDF import (LibreOffice, serial) | 1 |

### Bug reports
| queue | file | purpose | conc |
|---|---|---|---|
| `bug-report-ai` | bug-report-ai.job.ts | AI triage/classify a bug report | 2 |
| `bug-report-pdf` | bug-report-pdf.job.ts | render a bug-report PDF | 1 |
| `bug-report-analytics` | bug-report-analytics.job.ts | bug-report analytics aggregation | 1 |

### System / portal
| queue | file | purpose | conc |
|---|---|---|---|
| `system-settings` | generate-favicon-sizes.job.ts | resize favicon set (dispatches on `job.name`) | 1 |
| `portal-data-export` | portal-data-export.job.ts | beneficiary portal data export (GDPR) | 2 |
| `portal-anonymizer` | portal-account-anonymizer.job.ts | anonymize lapsed portal accounts | 1 |

## Dependencies

- `bullmq` + `../redis` (ioredis singleton) — every worker.
- `../ws/hub` — progress/result emits.
- `../prisma`, `../storage` (MinIO), `../chromium` (PDF), `../ai/*` (LLM/embeddings),
  `../adapters/helpdesk/*`, `@ga10/shared`.

## Don't

- Don't add a `*.job.ts` without registering its `*Worker` import **and** its
  `.close()` in `../index.ts` — otherwise it never runs and never drains.
- Don't invent a queue name; it must match the producer's `new Queue('name')` in
  `apps/web/src/server/queues/`.
- Don't put sync CPU-heavy work on the event loop, share a Prisma client with the
  web app, or store unencrypted sensitive data / unredacted PII in `job.data`.
- Don't skip the co-located `*.job.test.ts`.

## Related

- `../../AGENTS.md` (parent), `../scheduler/` (cron producers),
  `apps/web/src/server/queues/` (producers + `monitored.ts`).
- Rules: `.claude/rules/worker.md`, `.claude/rules/security.md`.
- Skills: `add-background-job`, `add-ocr-job`, `add-whisper-job`,
  `add-pdf-parse-job`, `add-anonymize-job`, `build-agent-task`.
