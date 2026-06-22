---
name: add-pdf-parse-job
description: "Use when adding a document parser that extracts structured JSON from PDF/DOCX/XLSX uploads (text + tables + sheets). Triggers on 'parse a document', 'extract text from PDF', 'parse uploaded spreadsheet', 'add a document parser job', 'normalize Office documents'. Specific to Gallium: BullMQ queue `parse-document` in `apps/worker/src/queues.ts`, dispatch on a discriminated `kind` (`'pdf' | 'docx' | 'xlsx'`), output normalized to `{ kind, text, metadata }` and stored at `s3://documents/<id>/parsed.json`, idempotent on the parsed.json key."
---

# Add PDF/Parse Job

## When to Use

- Adding a parser for one of PDF, DOCX, or XLSX (or a new format that fits the same dispatcher).
- The output is a normalized JSON envelope that downstream features (forms auto-fill, AI suggest, full-text search) consume.
- You want parsing to be idempotent and retried safely.
- Skip when the document is a scanned image (use `add-ocr-job`) or a structured PDF form response (use `add-pdf-template`).

## Inputs

- Discriminated input format: `{ kind: 'pdf' | 'docx' | 'xlsx'; documentId: string; userId: string; bucket: string; objectKey: string; }`.
- Whether to extract tables (DOCX/XLSX: yes; PDF: best-effort via layout-preserving mode).
- Locale for PDF layout heuristics (default `spa`).
- Concurrency (default 4 — these are I/O-bound).

## Output

- `apps/worker/src/jobs/parse-document.job.ts` — dispatcher + per-kind handler.
- Types in `packages/shared/src/types/jobs.ts` (`ParseDocumentJobData`, `ParseDocumentJobResult`).
- Zod mirror in `packages/shared/src/schemas/jobs.ts` with discriminated union on `kind`.
- Queue registered in `apps/worker/src/queues.ts` and bull-board adapter in `apps/worker/src/bull-board.ts`.
- Imported (worker starts) in `apps/worker/src/index.ts`.
- Producer in `apps/web/src/server/queues/parse-document.queue.ts`.
- Caller: the upload route, enqueuing after the S3 put + DB insert.

## Workflow

1. **Types** — `packages/shared/src/types/jobs.ts`:
   ```ts
   export type ParseKind = 'pdf' | 'docx' | 'xlsx';
   export interface ParseDocumentJobData {
     kind: ParseKind;
     documentId: string;
     userId: string;
     bucket: string;
     objectKey: string;
   }
   export interface ParseDocumentJobResult {
     kind: ParseKind;
     textKey: string;       // s3://documents/<id>/parsed.json
     summary: { pages?: number; sheets?: number; tables?: number; chars: number };
   }
   ```
2. **Zod** — discriminated union: `z.discriminatedUnion('kind', [pdfSchema, docxSchema, xlsxSchema])`.
3. **Dispatcher** — `apps/worker/src/jobs/parse-document.job.ts`:
   ```ts
   import { Worker, Job } from 'bullmq';
   import { getObject, putFile, exists } from '../storage';
   import { parsePdf } from './parsers/pdf';
   import { parseDocx } from './parsers/docx';
   import { parseXlsx } from './parsers/xlsx';
   import { bullmqConnection } from '../queues';

   const PARSED_KEY = (id: string) => `documents/${id}/parsed.json`;

   export async function processParseDocument(job: Job<ParseDocumentJobData, ParseDocumentJobResult>) {
     const data = job.data;

     // ponytail: idempotency — never re-parse when parsed.json already exists. Caller can force via job.opts.
     const force = (job.opts as any)?.force === true;
     const textKey = PARSED_KEY(data.documentId);
     if (!force && (await exists(data.bucket, textKey))) {
       return { kind: data.kind, textKey, summary: { chars: 0 }, cached: true } as any;
     }

     const buf = await getObject(data.bucket, data.objectKey);
     const result =
       data.kind === 'pdf'  ? await parsePdf(buf)  :
       data.kind === 'docx' ? await parseDocx(buf) :
                               await parseXlsx(buf);

     const envelope = { kind: data.kind, text: result.text, metadata: result.metadata };
     await putFile(textKey, Buffer.from(JSON.stringify(envelope)), 'application/json');
     return { kind: data.kind, textKey, summary: result.summary };
   }

   export const parseDocumentWorker = new Worker('parse-document', processParseDocument, {
     connection: bullmqConnection,
     concurrency: 4,
     limiter: { max: 8, duration: 1000 },
   });
   ```
4. **Per-kind parsers** — `apps/worker/src/jobs/parsers/`:
   - `pdf.ts` → `pdf-parse`: `const pdf = await pdfParse(buf); return { text: pdf.text, metadata: { pages: pdf.numpages }, summary: { pages: pdf.numpages, chars: pdf.text.length } }`.
   - `docx.ts` → `mammoth`: `const { value } = await mammoth.extractRawText({ buffer: buf }); return { text: value, metadata: {}, summary: { chars: value.length } }`. Use `mammoth.convertToHtml` when tables matter.
   - `xlsx.ts` → `exceljs`: stream rows, flatten to a single text buffer (`${sheet.title}\n${rows.map(r => r.join('\t')).join('\n')}\n`) plus `metadata.sheets = workbook.worksheets.length`.
5. **Queue registration** — `apps/worker/src/queues.ts`: `defaultJobOptions: { attempts: 2, backoff: { type: 'exponential', delay: 5000 } }`. Parses are deterministic; failures are usually real bugs.
6. **Bull-board** + **index import** as in `add-ocr-job`.
7. **Producer** — `apps/web/src/server/queues/parse-document.queue.ts`.
8. **Caller** — in `apps/web/src/app/api/documents/route.ts`, branch on `mimeType`:
   ```ts
   const kind = mimeType === 'application/pdf' ? 'pdf'
             : mimeType.includes('wordprocessingml') ? 'docx'
             : mimeType.includes('spreadsheetml') ? 'xlsx' : null;
   if (kind) await enqueueParseDocument({ kind, documentId: doc.id, userId: ctx.user!.id, bucket: 'documents', objectKey: key });
   ```
9. **Test** — `vi.mock('pdf-parse')`, `vi.mock('mammoth')`, `vi.mock('exceljs')`. Cover: dispatch by kind, idempotent re-run, force re-run, malformed DOCX (throw → BullMQ retries).

## Project Conventions

- **Normalized envelope** — every parser returns `{ kind, text, metadata }` in the JSON on S3. Do not return parser-specific shapes.
- **Idempotency** — `exists(parsed.json)` short-circuits the work. The only reason to re-parse is a schema change in the parser output — bump a schema version and pass `force: true`.
- **Concurrency 4** — these are I/O-bound (S3 in, S3 out). Raise only after profiling.
- **No OCR mixing** — text-native PDFs go to this queue; scanned PDFs go to OCR. Detect by checking if `pdf-parse` returns > 50 chars per page; if not, route to OCR instead.
- **Tables** — DOCX/XLSX tables survive into `text` as tab-joined rows. Consumers that need structured tables should parse `metadata.tables` instead of re-splitting text.
- **`putFile` from `apps/worker/src/storage.ts`** — do not instantiate your own S3 client.

## Reference

- pdf-parse: https://www.npmjs.com/package/pdf-parse
- mammoth: https://www.npmjs.com/package/mammoth#api
- exceljs: https://github.com/exceljs/exceljs#read-xlsx
- Storage helper: `apps/worker/src/storage.ts` (`putFile`, `getObject`, `exists`).
- BullMQ pattern: `.claude/skills/add-background-job/SKILL.md`.
- Related: `.claude/skills/add-ocr-job/SKILL.md` (scanned-PDF sibling).
