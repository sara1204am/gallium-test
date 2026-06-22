---
name: add-ocr-job
description: "Use when adding an OCR background job (Tesseract.js) with antivirus pre-scan (clamdjs) and MinIO storage of the extracted text. Triggers on 'add OCR for X', 'extract text from uploaded PDF', 'OCR scanned documents', 'queue an OCR job'. Specific to Gallium: BullMQ queue `ocr` in `apps/worker/src/queues.ts`, Tesseract worker lifecycle managed in `finally`, ClamAV pre-scan rejects + audits infected files before OCR ever runs, output text lives at `s3://documents/<id>/ocr.txt`."
---

# Add OCR Job

## When to Use

- Adding (or extending) a document OCR pipeline for uploaded scans/PDFs/images.
- Want antivirus gating (ClamAV via clamdjs) before any downstream processing.
- The job must be cancellable, retried, and visible in bull-board.
- Skip when the file is already text-native (use `add-pdf-parse-job` instead).

## Inputs

- Document type this queue handles (e.g. `id-card`, `medical-report`, `invoice`).
- Locale(s) for Tesseract (`spa`, `eng`, `spa+eng`); default `spa+eng`.
- Concurrency (default 2 — Tesseract is CPU-heavy).
- Rate limit (default 4 jobs/sec).
- Output bucket key convention (default `s3://documents/<id>/ocr.txt`).

## Output

- `apps/worker/src/jobs/ocr.job.ts` — `OcrProcessor` exported.
- Types in `packages/shared/src/types/jobs.ts` (`OcrJobData`, `OcrJobResult`).
- Zod mirror in `packages/shared/src/schemas/jobs.ts`.
- Queue registered in `apps/worker/src/queues.ts` and bull-board adapter in `apps/worker/src/bull-board.ts`.
- Imported (worker starts) in `apps/worker/src/index.ts`.
- Producer in `apps/web/src/server/queues/ocr.queue.ts`.
- Producer called from the upload route `apps/web/src/app/api/documents/route.ts`.
- Audit row written when ClamAV rejects (table: `document_audit`).

## Workflow

1. **Types** — `packages/shared/src/types/jobs.ts`:
   ```ts
   export interface OcrJobData {
     documentId: string;
     userId: string;
     locale?: 'spa' | 'eng' | 'spa+eng';
     bucket: string;
     objectKey: string;
   }
   export interface OcrJobResult {
     textKey: string;     // s3://documents/<id>/ocr.txt
     confidence: number;  // 0..100
     pageCount: number;
   }
   ```
2. **Zod** mirror in `packages/shared/src/schemas/jobs.ts` (strict, `.passthrough()` only on input).
3. **Processor** — `apps/worker/src/jobs/ocr.job.ts`:
   ```ts
   import { Worker, Job } from 'bullmq';
   import { createWorker as createTesseract } from 'tesseract.js';
   import clamd from 'clamdjs';
   import { getObject, putFile } from '../storage';
   import { logAudit } from '../audit';
   import { bullmqConnection } from '../queues';

   interface OcrJob { name: 'run'; data: OcrJobData; }
   export async function processOcr(job: Job<OcrJobData, OcrJobResult>): Promise<OcrJobResult> {
     const buf = await getObject(job.data.bucket, job.data.objectKey);

     // ponytail: AV scan before any processing — one rejection is a security incident.
     const scan = await clamd.scanBuffer(buf);
     if (scan.includes('FOUND')) {
       await logAudit({ kind: 'ocr.av_reject', documentId: job.data.documentId, userId: job.data.userId, signature: scan });
       throw new Error('infected'); // BullMQ retries are pointless here; surface as failure.
     }

     const worker = await createTesseract('spa+eng');
     try {
       const { data } = await worker.recognize(buf);
       const text = data.text;
       const confidence = data.confidence;
       const pageCount = data.blocks ? Math.max(1, data.blocks.length) : 1;
       const textKey = `documents/${job.data.documentId}/ocr.txt`;
       await putFile(textKey, Buffer.from(text, 'utf8'), 'text/plain; charset=utf-8');
       return { textKey, confidence, pageCount };
     } finally {
       await worker.terminate(); // ponytail: Tesseract workers leak handles if not terminated.
     }
   }

   export const ocrWorker = new Worker('ocr', processOcr, {
     connection: bullmqConnection,
     concurrency: 2,
     limiter: { max: 4, duration: 1000 },
   });
   ```
4. **Queue registration** — `apps/worker/src/queues.ts`: export `ocrQueue` mirroring the OCR job data type and `defaultJobOptions: { attempts: 2, backoff: { type: 'exponential', delay: 5000 }, removeOnFail: { age: 7*24*60*60 }, removeOnComplete: { age: 24*60*60 } }`. Audit-relevant failures stay in Redis 7 days.
5. **Bull-board** — `apps/worker/src/bull-board.ts`: `new BullMQAdapter(new Queue('ocr', { connection: redis }))`.
6. **Index** — `apps/worker/src/index.ts`: `import { ocrWorker } from './jobs/ocr.job'` (so the worker is instantiated at boot).
7. **Producer** — `apps/web/src/server/queues/ocr.queue.ts`:
   ```ts
   import { Queue } from 'bullmq';
   import { redisConnection } from '@/server/redis';
   export const ocrQueue = new Queue<OcrJobData>('ocr', { connection: redisConnection });
   export const enqueueOcr = (data: OcrJobData) => ocrQueue.add('run', data);
   ```
8. **Enqueue from upload** — in `apps/web/src/app/api/documents/route.ts`, after the S3 `putObject` and DB insert, `await enqueueOcr({ documentId: doc.id, userId: ctx.user!.id, bucket: 'documents', objectKey: key })`.
9. **Test** — `vi.mock('tesseract.js')`, `vi.mock('clamdjs')`, `vi.mock('../storage')`. Cover: AV clean → text uploaded, AV infected → audit logged + job fails, Tesseract throws → `terminate()` called.

## Project Conventions

- **Concurrency 2** — Tesseract.js is single-threaded per worker; do not raise concurrency without measuring CPU.
- **`finally { worker.terminate() }`** — non-negotiable. Leaked workers accumulate as zombies across restarts.
- **ClamAV before OCR** — never let untrusted bytes reach Tesseract. If `clamd` is unreachable, fail closed (throw) and let BullMQ retry with backoff.
- **`removeOnFail: { age: 7*24*60*60 }`** — failure metadata is audit evidence; do not shorten.
- **`putFile` from `apps/worker/src/storage.ts`** — do not instantiate your own S3 client.
- **Locale default `spa+eng`** — match the project's primary beneficiaries; override per-call only when the document language is known.
- **No beneficiary names in logs** — log `documentId`, `userId`, `confidence`, `pageCount` only.

## Reference

- Tesseract.js: https://github.com/naptha/tesseract.js#api
- clamdjs: https://www.npmjs.com/package/clamdjs
- Storage helper: `apps/worker/src/storage.ts:23` (`putFile`).
- Existing audit logger: `apps/worker/src/audit.ts`.
- BullMQ pattern: `.claude/skills/add-background-job/SKILL.md`.
- ADR: `docs/adr/0007-document-pipeline.md`.
