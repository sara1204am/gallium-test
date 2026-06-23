---
name: add-anonymize-job
description: "Use when adding a PII anonymization job for GDPR-compliant redaction of beneficiary documents (text + HTML). Triggers on 'redact PII', 'anonymize a document', 'GDPR redaction job', 'mask beneficiary fields', 'redact a PDF/DOCX transcript'. Specific to Gallium: BullMQ queue `anonymize` in `apps/worker/src/queues.ts`, rules live in `apps/worker/src/services/anonymize-rules.ts` (testable in isolation), redacted text stored at `s3://documents/<id>/anonymized.txt` + report at `s3://documents/<id>/anonymize-report.json`, NEVER log unredacted content — audit log references `documentId` only."
---

# Add Anonymize Job

## When to Use

- Adding a redaction step to the document pipeline (post-OCR / post-parse, pre-AI or pre-export).
- Adding a new redaction rule (DNI/NIE, IBAN, custom field) to the rule engine.
- The output must include both the redacted text and a structured report (counts per rule, span offsets) for audit.
- Skip when the goal is encryption-at-rest (use bucket policy + KMS instead).

## Inputs

- Source: a parsed/OCR'd text artifact at `s3://documents/<id>/{parsed|ocr}.txt`, OR raw HTML to run through DOMPurify.
- Rule overrides per job (optional `rules` field on the job data).
- Concurrency (default 4).
- Whether to also move the original to cold storage (default: mark `redacted-at` column on `documents` only).

## Output

- `apps/worker/src/jobs/anonymize.job.ts` — `AnonymizeProcessor` exported.
- Rule engine at `apps/worker/src/services/anonymize-rules.ts` (pure, fully unit-tested).
- Types in `packages/shared/src/types/jobs.ts` (`AnonymizeJobData`, `AnonymizeJobResult`, `RedactionSpan`).
- Zod mirror in `packages/shared/src/schemas/jobs.ts`.
- Queue registered in `apps/worker/src/queues.ts` and bull-board adapter in `apps/worker/src/bull-board.ts`.
- Imported (worker starts) in `apps/worker/src/index.ts`.
- Producer in `apps/web/src/server/queues/anonymize.queue.ts`.
- Caller: chained after parse/OCR (in the upload route) OR retroactively via an admin tool.
- `documents.redacted_at` updated on success.

## Workflow

1. **Types** — `packages/shared/src/types/jobs.ts`:
   ```ts
   export interface AnonymizeRules {
     emails?: boolean;
     phones?: boolean;       // libphonenumber-js
     dniNie?: boolean;       // ES national ID regex
     iban?: boolean;         // IBAN regex
     names?: boolean;        // gazetteer-backed; off by default (false positives)
     custom?: Array<{ name: string; pattern: string; replacement: string }>;
   }
   export interface AnonymizeJobData {
     documentId: string;
     userId: string;
     source: { bucket: string; objectKey: string };     // expects .txt or .html
     kind: 'text' | 'html';
     rules?: AnonymizeRules;
   }
   export interface RedactionSpan { rule: string; start: number; end: number; replacement: string; }
   export interface AnonymizeReport { rules: Record<string, number>; spans: RedactionSpan[]; totalChars: number; }
   export interface AnonymizeJobResult {
     anonymizedKey: string;        // s3://documents/<id>/anonymized.txt
     reportKey: string;            // s3://documents/<id>/anonymize-report.json
     counts: Record<string, number>;
   }
   ```
2. **Rule engine** — `apps/worker/src/services/anonymize-rules.ts`:
   ```ts
   import { parsePhoneNumberFromString } from 'libphonenumber-js';
   import createDOMPurify from 'dompurify';
   import { JSDOM } from 'jsdom';

   const RE = {
     email: /\b[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+\.[A-Z]{2,}\b/gi,
     dniNie: /\b[XYZ]?\d{7,8}[A-Z]\b/g,
     iban: /\b[A-Z]{2}\d{2}[A-Z0-9]{10,30}\b/g,
   };

   export function redactText(input: string, rules: Required<AnonymizeRules>): { text: string; report: AnonymizeReport } {
     const spans: RedactionSpan[] = [];
     let text = input;
     if (rules.emails) text = apply(text, RE.email, '[EMAIL]', 'email', spans);
     if (rules.phones) text = applyPhone(text, spans);
     if (rules.dniNie) text = apply(text, RE.dniNie, '[DNI]', 'dniNie', spans);
     if (rules.iban)   text = apply(text, RE.iban,   '[IBAN]', 'iban', spans);
     for (const c of rules.custom) text = apply(text, new RegExp(c.pattern, 'g'), c.replacement, c.name, spans);
     return { text, report: tally(spans, input.length) };
   }

   export function redactHtml(input: string, rules: Required<AnonymizeRules>) {
     const dompurify = createDOMPurify(new JSDOM('').window as unknown as Window);
     const safe = dompurify.sanitize(input, { FORBID_TAGS: ['script', 'style'] });
     return redactText(safe, rules);
   }
   ```
3. **Processor** — `apps/worker/src/jobs/anonymize.job.ts`:
   ```ts
   import { Worker, Job } from 'bullmq';
   import { getObject, putFile } from '../storage';
   import { prisma } from '../db';
   import { logAudit } from '../audit';
   import { redactText, redactHtml } from '../services/anonymize-rules';
   import { bullmqConnection } from '../queues';

   const DEFAULTS: Required<AnonymizeRules> = { emails: true, phones: true, dniNie: true, iban: true, names: false, custom: [] };

   export async function processAnonymize(job: Job<AnonymizeJobData, AnonymizeJobResult>): Promise<AnonymizeJobResult> {
     const { documentId, userId, source, kind } = job.data;
     const rules = { ...DEFAULTS, ...(job.data.rules ?? {}) };
     const buf = await getObject(source.bucket, source.objectKey);
     const text = buf.toString('utf8');

     const { text: redacted, report } = kind === 'html' ? redactHtml(text, rules) : redactText(text, rules);

     const anonymizedKey = `documents/${documentId}/anonymized.txt`;
     const reportKey = `documents/${documentId}/anonymize-report.json`;
     await putFile(anonymizedKey, Buffer.from(redacted, 'utf8'), 'text/plain; charset=utf-8');
     await putFile(reportKey, Buffer.from(JSON.stringify(report, null, 2)), 'application/json');

     await prisma.document.update({ where: { id: documentId }, data: { redactedAt: new Date() } });
     await logAudit({ kind: 'document.anonymized', documentId, userId, counts: report.rules });
     // ponytail: NEVER log `text` or `redacted` — only documentId + counts.
     return { anonymizedKey, reportKey, counts: report.rules };
   }

   export const anonymizeWorker = new Worker('anonymize', processAnonymize, {
     connection: bullmqConnection,
     concurrency: 4,
     limiter: { max: 8, duration: 1000 },
   });
   ```
4. **Queue registration** — `apps/worker/src/queues.ts`: `defaultJobOptions: { attempts: 1, removeOnFail: { age: 90*24*60*60 } }` — failures are kept 90 days for compliance review; not retried (rule bugs need a code fix, not a retry).
5. **Bull-board** + **index import** as in `add-ocr-job`.
6. **Producer** — `apps/web/src/server/queues/anonymize.queue.ts`.
7. **Caller** — chain after parse/OCR: `await enqueueParseDocument(...).then(j => enqueueAnonymize({ documentId, userId, source: { bucket: 'documents', objectKey: `documents/${documentId}/parsed.json` }, kind: 'text' }))`. For retroactive runs, expose an admin route guarded by `withAuth` + casbin `documents.redact` permission.
8. **Tests** — three layers:
   - Rule engine: pure-function tests over a fixture corpus (`tests/fixtures/anonymize/*.txt`).
   - Processor: `vi.mock('../db')`, `vi.mock('../storage')`, `vi.mock('../audit')`. Assert redacted text + report written, `redactedAt` updated.
   - PII policy: assert `processAnonymize` source contains zero `console.log` / `logger.info` of `text` / `redacted` (grep-style static check in CI).

## Project Conventions

- **Rules live in `anonymize-rules.ts`** — pure, no I/O, no Prisma, no logging. Anything impure belongs in the job.
- **Defaults** — `emails`, `phones`, `dniNie`, `iban` ON; `names` OFF (gazetteer has too many false positives for Spanish beneficiary records — turn on only after a labelled evaluation).
- **`names: true` requires an ADR** — gazetteer-backed name detection is high-risk; document the false-positive budget and evaluation set in `docs/adr/`.
- **NEVER log unredacted text.** Audit log lines reference `documentId` only. The PR adding any `console.log(text)` will be rejected.
- **`attempts: 1`** — redaction failures are deterministic; retrying just amplifies the PII footprint in worker logs.
- **GDPR retention** — `removeOnFail: { age: 90*24*60*60 }`; failed jobs persist for compliance review, never auto-cleaned.
- **`putFile` from `apps/worker/src/storage.ts`** — do not instantiate your own S3 client.
- **DOMPurify on HTML** — call only inside `redactHtml`; never on already-redacted text (would re-encode `&amp;` and break span offsets).

## Reference

- libphonenumber-js: https://github.com/catamphetamine/libphonenumber-js
- DOMPurify: https://github.com/cure53/DOMPurify
- Storage helper: `apps/worker/src/storage.ts`.
- Rule engine: `apps/worker/src/services/anonymize-rules.ts` (start here).
- Audit logger: `apps/worker/src/audit.ts`.
- BullMQ pattern: `.claude/skills/add-background-job/SKILL.md`.
- ADR: `docs/adr/0019-pii-redaction.md` (rules rationale), `docs/adr/0007-document-pipeline.md` (placement in pipeline).
