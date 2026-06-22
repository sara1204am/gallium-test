---
name: add-pdf-template
description: "Use when adding a new server-rendered PDF template to the worker (certificates, attestations, receipts, ID cards). Triggers on requests like 'create a new PDF template', 'add a generated document', 'add a certificate generator', 'add a signed PDF for X'. Specific to Gallium: `@react-pdf/renderer` for the document, BullMQ job in the worker, MinIO upload, optional digital signature via `@signpdf/signpdf`."
---

# Add PDF Template

## When to Use

- Adding a new server-generated PDF (certificate, attestation, receipt, ID card, contract).
- Existing pattern at `apps/web/src/app/api/form-engine/pdf/[responseId]/route.ts` (form response PDF) and the report pipeline (`apps/worker/src/jobs/report-generate.job.ts`).
- Skip this skill when the PDF is purely a one-off client download from already-rendered HTML — use a Next.js Route Handler with `renderToBuffer` instead.

## Inputs

- Template name (PascalCase, e.g. `Certificate`).
- Document data shape (Zod schema lives in `packages/shared/src/schemas/<name>.ts`).
- Output: a single PDF uploaded to MinIO; job returns `{ fileKey, contentType }`.
- Whether the PDF needs a digital signature (default: no).

## Output

- `apps/worker/src/templates/<name>.pdf.tsx` — `<Document>` JSX.
- `apps/worker/src/jobs/generate-<name>.job.ts` — BullMQ consumer.
- Producer in `apps/web/src/server/queues/<name>.queue.ts`.
- Optional web route in `apps/web/src/app/api/<name>/route.ts`.
- Registered in `apps/worker/src/bull-board.ts` and imported in `apps/worker/src/index.ts`.
- New i18n namespace under `templates.<name>`.

## Workflow

1. **Types** — `packages/shared/src/types/jobs.ts`: add `<Name>JobData` (extend `BaseJobData`) and `<Name>JobResult = { fileKey: string; contentType: string }`. Mirror in `packages/shared/src/schemas/jobs.ts` as Zod.
2. **Template component** — `apps/worker/src/templates/<name>.pdf.tsx`:
   ```tsx
   import { Document, Page, Text, View, StyleSheet, Image } from '@react-pdf/renderer';
   export interface <Name>PdfProps { data: <Name>JobData; logoPath?: string; }
   export function <Name>Pdf({ data, logoPath }: <Name>PdfProps) { /* JSX */ }
   ```
   Register Arabic font once at module top: `Font.register({ family: 'NotoSansArabic', src: '/fonts/NotoSansArabic-Regular.ttf' })` inside try/catch (mirror `FormResponsePdf.tsx`).
3. **Render helper** — same file, export `render<Name>(data) => Promise<Buffer>` using `renderToBuffer` from `@react-pdf/renderer`:
   ```ts
   import { renderToBuffer } from '@react-pdf/renderer';
   import { createElement } from 'react';
   export async function render<Name>(data: <Name>JobData): Promise<Buffer> {
     return renderToBuffer(createElement(<Name>Pdf, { data }));
   }
   ```
4. **Job** — `apps/worker/src/jobs/generate-<name>.job.ts`, copy from `_templates/worker-job.template.ts`. After rendering:
   ```ts
   import { putFile } from '../storage';
   const buffer = await render<Name>(data);
   const fileKey = `templates/<name>/${job.id}.pdf`;
   await putFile(fileKey, buffer, 'application/pdf');
   return { fileKey, contentType: 'application/pdf' };
   ```
5. **(Optional) Digital signature** — for signed PDFs, use the shared signer at `apps/worker/src/jobs/sign-report-pki.ts` (`signGeneratedReportPdf`) as a reference; the PKCS#12 keystore path lives in `env.P12_KEYSTORE_PATH`. Placeholder injection uses `plainAddPlaceholder` from `@signpdf/placeholder-pdf-lib` before signing.
6. **Producer** — `apps/web/src/server/queues/<name>.queue.ts` (model on `bug-report-pdf.queue.ts`):
   ```ts
   export const <name>Queue = new Queue<<Name>JobData>('<name>', { connection: bullmqConnection.connection, defaultJobOptions: { attempts: 3, backoff: { type: 'exponential', delay: 2000 } } });
   export const enqueue<Name> = (data: <Name>JobData) => <name>Queue.add('run', data);
   ```
7. **Web route** (optional) — `apps/web/src/app/api/<name>/route.ts`:
   ```ts
   export const POST = withAuth(async ({ req, ctx }) => {
     const data = <name>Schema.parse(await req.json());
     const job = await enqueue<Name>({ ...data, userId: ctx.user!.id });
     return json({ jobId: job.id }, 202);
   });
   ```
   For portal-side endpoints, use `withPortalAuth` and source `beneficiaryId` from `claims.beneficiaryId`.
8. **Register** — add `new BullMQAdapter(new Queue('<name>', { connection: redis }))` in `apps/worker/src/bull-board.ts`. Add `import { <name>Worker } from './jobs/generate-<name>.job'` in `apps/worker/src/index.ts`.
9. **i18n** — add keys under `templates.<name>` in `apps/web/messages/en.json` (en + 6 others). Run `pnpm db:seed-i18n` to mirror into the `translation_*` DB tables.

## Project Conventions

- **Use `@react-pdf/renderer`**, not Puppeteer — Puppeteer is reserved for HTML-canvas reports (`report-generate.job.ts`).
- **`renderToBuffer` only** — never `renderToStream` for synchronous web/worker paths.
- **MinIO keys** — prefix by domain (`templates/<name>/<id>.pdf`, `reports/<id>.pdf`).
- **`putFile` from `apps/worker/src/storage.ts`** — do not instantiate your own S3 client.
- **Job retries** — 3 attempts with exponential backoff; signing failures are NOT retried (set `attempts: 1` if signing).
- **Do not import from `apps/web`** in the worker — keep types in `@ga10/shared`.
- **Bull-board** — the producer in `apps/web` and the bull-board registration in the worker both construct a `new Queue(name, { connection })` against the same Redis. This is intentional.
- **TypeScript strict** — no `any`; if unavoidable, comment `// AI: any allowed because <reason>`.

## Reference

- Existing component: `apps/web/src/components/forms/pdf/FormResponsePdf.tsx` (canonical PDF component).
- Existing route: `apps/web/src/app/api/form-engine/pdf/[responseId]/route.ts:91` (`renderToBuffer` usage).
- Existing job: `apps/worker/src/jobs/report-generate.job.ts` (signing path).
- Storage helper: `apps/worker/src/storage.ts:23` (`putFile`).
- BullMQ pattern: `apps/web/src/server/queues/AGENTS.md`.
- Template: `_templates/worker-job.template.ts`.
- Library docs: `@react-pdf/renderer` v4 (`renderToBuffer`), `@signpdf/signpdf` v3.
