# Importar documento → plantilla editable (F2b: DOCX, async worker + LibreOffice) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Aceptar DOCX en el flujo de import. Como DOCX no se puede rasterizar en la web (necesita LibreOffice), el flujo es asíncrono: la ruta web guarda el DOCX en S3, crea una fila `ReportDocumentImport` y encola un job; el **worker** corre LibreOffice (DOCX→PDF) y sube el PDF a S3; notifica por WebSocket; el cliente llama una ruta web que corre la visión sobre ese PDF **reutilizando `recognizePdfToSpec` de F2a** → `RecognizedSpec` → mismo panel/generate de F1.

**Architecture:** El worker SOLO convierte DOCX→PDF (su capacidad pesada única). TODA la IA/visión corre en web (`recognizePdfToSpec` → `rasterizePdfFirstPage` → `recognizeImageToSpec` → `runVision`), preservando el cumplimiento §19 (provider-policy + `ai_prompt_log`). Async vía BullMQ + WebSocket (infra existente: `report-generate` queue/worker pattern, `hub.emit`, hook `useWebSocket`). Estado persistido en `ReportDocumentImport` (Prisma) para seguridad (mapeo server-owned `importId`→`pdfKey`+`ownerId`) y para que sobreviva recargas.

**Tech Stack:** BullMQ (`bullmqConnection` web / `redis` worker), MinIO storage (`storage.put/get` web · `putFile/getFile` worker), LibreOffice headless (`soffice --convert-to pdf`, vía `child_process.execFile` — PRIMER uso de child_process en el worker), Prisma 6 (nueva tabla + migración), raw `ws` hub + `useWebSocket`, Vitest. Reusa F2a (`recognizePdfToSpec`) + F1 (panel/generate/mapper/schema).

**Alcance:** SOLO DOCX (.docx). Primera página (consistente con F2a, vía DOCX→PDF→1ª página). Reusa toda la cola de reconocimiento de F2a/F1. Añade: 1 tabla Prisma, 1 queue, 1 worker job (DOCX→PDF), LibreOffice en el Docker del worker, 2 rutas web (upload-async + recognize-converted), rama async en `useDocumentImport`.

> ⚠️ **LIMITACIÓN DE VERIFICACIÓN:** la conversión real con `soffice` y el build del Docker del worker NO se pueden ejecutar en el entorno de desarrollo Windows actual. La función `convertDocxToPdf` y el Dockerfile se implementan y se testean con **mocks** (se verifica la orquestación, los args de `soffice`, el manejo de temp files), pero la conversión LibreOffice real requiere **verificación en deploy** (entorno Linux/Docker con LibreOffice instalado). Las tareas afectadas (T2 converter, T4 Dockerfile) lo indican explícitamente.

---

## Contratos verificados (anclas)

- **Reuso F2a:** `recognizePdfToSpec(ctx: RequestContext, buffer: Buffer) → Promise<RecognizedSpec>` (`apps/web/src/server/services/report-import.service.ts`). El output del worker (un PDF) se le pasa tal cual.
- **Queue producer (web):** `new Queue<T>('name', { connection: bullmqConnection.connection, defaultJobOptions })`; `import { bullmqConnection } from '@/server/redis'`. Enqueue: `const job = await queue.add('jobName', data)` → `job.id` (string|undefined). Patrón: `apps/web/src/server/queues/report-generate.queue.ts`.
- **Worker consumer:** `new Worker<T>('name', processor, { connection: redis, concurrency })`; `import { redis } from '../redis'; import { hub } from '../ws/hub'; import { getFile, putFile } from '../storage'; import { prisma } from '../prisma'; import { logger } from '../logger'`. Patrón: `apps/worker/src/jobs/report-generate.job.ts`. Registro: import + `<name>Worker.close()` en `apps/worker/src/index.ts` (`shutdown`).
- **JobData duplicado** en queue (web) y worker (NO cross-app import; el alias `@/` no cruza apps). Convención documentada en `ocr.job.ts`/`report-generate.job.ts`.
- **Storage web:** `storage.put(key, Buffer|Readable, mime) → {key,etag}`; `storage.get(key) → Readable`; `storage.delete(key)`. `import { storage } from '@/server/storage'`.
- **Storage worker:** `putFile(key, Buffer, contentType)`, `getFile(key) → Readable`. Download-to-Buffer: el `streamToBuffer` de `ocr.job.ts` (inline, `for await ... chunks`).
- **WS hub (worker):** `hub.emit(channel, event, payload)`; canal `\`user:${userId}\``; eventos del módulo reports: `'job:done'` / `'job:error'` con `{ jobId, type, result|error }`. `import { hub } from '../ws/hub'`.
- **WS client (web):** `useWebSocket({ onMessage: (event, payload) => {...} })`; filtro idiom (de `admin/import/import-client.tsx`): `if (event === 'job:done' && (payload as any).jobId === jobId) {...}`. `import { useWebSocket } from '@/hooks/useWebSocket'`.
- **Worker Dockerfile:** `apps/worker/Dockerfile`, base `node:22-alpine`, runner stage instala via `apk add --no-cache ...` (corre como user no-root `worker` uid 1001). `REPORT_JOB_TIMEOUT_MS` ya existe en `apps/worker/src/env.ts`.
- **Prisma:** `apps/web/prisma/schema.prisma`. Convención: `status String @db.VarChar(20)` (sin enums), `updatedAt Float @map("updated_at")` (epoch segundos, la app setea `Date.now()/1000`), `createdAt DateTime @default(now())`. Migración: `pnpm --filter @ga10/web exec prisma migrate dev --name <change>`.
- **Ruta actual:** `apps/web/src/app/api/reports/ai/import-document/route.ts` — hoy DOCX cae en `400 invalid_file` (F2a). F2b cambia esa rama a async.

---

## File Structure

**Crear:**
- `apps/web/prisma/migrations/<ts>_report_document_import/migration.sql` — generado por prisma.
- `apps/web/src/server/queues/report-docx-import.queue.ts` — queue producer + `DocxImportJobData`.
- `apps/worker/src/jobs/libreoffice.ts` — `convertDocxToPdf(buffer)` (execFile soffice). DEPLOY-VERIFIED.
- `apps/worker/src/jobs/libreoffice.test.ts` — mock child_process, asserts args/temp handling.
- `apps/worker/src/jobs/report-docx-import.processor.ts` — `processDocxImport(job)` (orquestación pura, testeable).
- `apps/worker/src/jobs/report-docx-import.processor.test.ts` — mock libreoffice/storage/prisma/hub.
- `apps/worker/src/jobs/report-docx-import.job.ts` — `new Worker(...)` wiring (trivial).
- `apps/web/src/app/api/reports/ai/import-document/recognize-converted/route.ts` — importId → visión sobre PDF + cleanup.
- `apps/web/src/app/api/reports/ai/import-document/recognize-converted/route.test.ts`.

**Modificar:**
- `apps/web/prisma/schema.prisma` — modelo `ReportDocumentImport`.
- `apps/worker/Dockerfile` — `apk add libreoffice` + fonts + HOME/profile. DEPLOY-VERIFIED.
- `apps/worker/src/index.ts` — registrar/cerrar `reportDocxImportWorker`.
- `apps/web/src/app/api/reports/ai/import-document/route.ts` — DOCX → async (store + row + enqueue + 202).
- `apps/web/src/app/api/reports/ai/import-document/route.test.ts` — DOCX ahora 202 async.
- `apps/web/src/components/reports/designer/copilot/useDocumentImport.ts` — rama async (ws + recognize-converted) + estado `converting`.
- `apps/web/src/components/reports/designer/copilot/useDocumentImport.test.ts` — flujo async.
- `apps/web/messages/en.json` (+ sync) — string `converting`.

---

## Task 1: Prisma model `ReportDocumentImport` + migración

**Files:**
- Modify: `apps/web/prisma/schema.prisma`
- Create: `apps/web/prisma/migrations/<ts>_report_document_import/` (generado)

- [ ] **Step 1: Añadir el modelo**

In `apps/web/prisma/schema.prisma`, near the `ReportTemplate` / `GeneratedReport` models, add:

```prisma
model ReportDocumentImport {
  id           String   @id @default(uuid()) @db.VarChar(50)
  ownerId      String   @map("owner_id") @db.VarChar(50)
  status       String   @db.VarChar(20)   // converting | converted | recognized | failed
  format       String   @db.VarChar(20)   // docx
  sourceKey    String   @map("source_key") @db.VarChar(500)
  pdfKey       String?  @map("pdf_key") @db.VarChar(500)
  jobId        String?  @map("job_id") @db.VarChar(80)
  specJson     Json?    @map("spec_json")
  errorMessage String?  @map("error_message") @db.Text
  createdAt    DateTime @default(now()) @map("created_at") @db.Timestamp(0)
  updatedAt    Float    @map("updated_at")

  @@index([ownerId])
  @@map("report_document_import")
}
```

- [ ] **Step 2: Generar la migración**

Run: `$env:TEMP='D:\Temp'; $env:TMP='D:\Temp'; pnpm --filter @ga10/web exec prisma migrate dev --name report_document_import`
Expected: crea `apps/web/prisma/migrations/<ts>_report_document_import/migration.sql` (CREATE TABLE report_document_import ...) y regenera el cliente Prisma. Review the SQL is additive (CREATE TABLE + CREATE INDEX only — no drops).

> NOTE: requiere una DB de desarrollo levantada (`docker compose up -d postgres`). Si no hay DB disponible en el entorno, en su lugar correr `prisma migrate diff` para generar el SQL y `prisma generate` para el cliente, y dejar documentado que `migrate deploy` se corre en el entorno con DB. Reportar cuál camino se usó.

- [ ] **Step 3: Verificar typecheck (cliente Prisma regenerado)**

Run: `$env:TEMP='D:\Temp'; $env:TMP='D:\Temp'; pnpm --filter @ga10/web exec tsc --noEmit`
Expected: 0 errores; `prisma.reportDocumentImport` ya está tipado.

- [ ] **Step 4: Commit**

```bash
git add apps/web/prisma/schema.prisma apps/web/prisma/migrations
git commit -m "feat(reports): ReportDocumentImport model + migration (async docx import state)"
```

---

## Task 2: Converter LibreOffice (`libreoffice.ts`) — DEPLOY-VERIFIED

> ⚠️ La ejecución real de `soffice` NO corre en el entorno de test (no hay LibreOffice). El test mockea `child_process.execFile` para verificar los ARGUMENTOS de soffice, la escritura del temp y la lectura del PDF. La conversión real se valida en deploy (worker Docker con LibreOffice).

**Files:**
- Create: `apps/worker/src/jobs/libreoffice.ts`
- Create: `apps/worker/src/jobs/libreoffice.test.ts`

- [ ] **Step 1: Escribir el test que falla**

Create `apps/worker/src/jobs/libreoffice.test.ts`:

```ts
import { describe, expect, it, vi, beforeEach } from 'vitest';

vi.mock('node:child_process', () => ({ execFile: vi.fn() }));
vi.mock('node:fs/promises', () => ({
  mkdtemp: vi.fn().mockResolvedValue('/tmp/docx-x'),
  writeFile: vi.fn().mockResolvedValue(undefined),
  readFile: vi.fn().mockResolvedValue(Buffer.from('%PDF-1.4 fake')),
  rm: vi.fn().mockResolvedValue(undefined),
}));

import { execFile } from 'node:child_process';
import { readFile, rm } from 'node:fs/promises';
import { convertDocxToPdf } from './libreoffice';

beforeEach(() => {
  // execFile is callback-style; make it call back success.
  vi.mocked(execFile).mockImplementation(((_cmd: string, _args: string[], _opts: unknown, cb: (e: Error | null) => void) => {
    cb(null);
    return {} as never;
  }) as never);
});

describe('convertDocxToPdf', () => {
  it('invokes soffice headless --convert-to pdf and returns the PDF buffer', async () => {
    const out = await convertDocxToPdf(Buffer.from('docx-bytes'));
    expect(out.subarray(0, 4).toString()).toBe('%PDF');
    const args = vi.mocked(execFile).mock.calls[0]![1] as string[];
    expect(args).toContain('--headless');
    expect(args).toContain('--convert-to');
    expect(args).toContain('pdf');
    expect(args.some((a) => a.startsWith('-env:UserInstallation='))).toBe(true);
    expect(readFile).toHaveBeenCalled();
    expect(rm).toHaveBeenCalled(); // temp dir cleaned up
  });
});
```

- [ ] **Step 2: Correr y ver que falla**

Run: `$env:TEMP='D:\Temp'; $env:TMP='D:\Temp'; pnpm --filter @ga10/worker test src/jobs/libreoffice.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Implementar el converter**

Create `apps/worker/src/jobs/libreoffice.ts`:

```ts
// DOCX → PDF via headless LibreOffice. First child_process usage in the worker.
// Verified in deploy (the worker Docker image installs `libreoffice`); the unit
// test mocks child_process/fs to verify the invocation + temp-file handling.
import { execFile } from 'node:child_process';
import { promisify } from 'node:util';
import { mkdtemp, writeFile, readFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';

const execFileP = promisify(execFile);
const SOFFICE = process.env.SOFFICE_PATH ?? 'soffice';
const TIMEOUT_MS = Number(process.env.REPORT_JOB_TIMEOUT_MS) || 60_000;

export async function convertDocxToPdf(docx: Buffer): Promise<Buffer> {
  const dir = await mkdtemp(join(tmpdir(), 'docx-'));
  try {
    const inPath = join(dir, 'in.docx');
    await writeFile(inPath, docx);
    // Headless conversion. UserInstallation points the LO profile at a writable
    // temp dir (the container runs as non-root, $HOME may be read-only).
    await execFileP(
      SOFFICE,
      ['--headless', `-env:UserInstallation=file://${join(dir, 'lo')}`, '--convert-to', 'pdf', '--outdir', dir, inPath],
      { timeout: TIMEOUT_MS },
    );
    return await readFile(join(dir, 'in.pdf'));
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}
```

- [ ] **Step 4: Correr y ver que pasa**

Run: `$env:TEMP='D:\Temp'; $env:TMP='D:\Temp'; pnpm --filter @ga10/worker test src/jobs/libreoffice.test.ts`
Expected: PASS. (The `promisify(execFile)` over the mocked callback-style `execFile` resolves; `readFile` returns the fake PDF.) If the promisify/mock interaction is awkward, instead mock `node:util`'s `promisify` to return an async fn, or export an injectable exec — keep the PUBLIC contract `convertDocxToPdf(buffer) → Promise<Buffer>` stable and report what you did.

- [ ] **Step 5: Typecheck + commit**

```bash
$env:TEMP='D:\Temp'; $env:TMP='D:\Temp'; pnpm --filter @ga10/worker exec tsc --noEmit
git add apps/worker/src/jobs/libreoffice.ts apps/worker/src/jobs/libreoffice.test.ts
git commit -m "feat(reports): LibreOffice DOCX->PDF converter (worker, deploy-verified)"
```

---

## Task 3: Worker queue (web) + processor + job wiring

**Files:**
- Create: `apps/web/src/server/queues/report-docx-import.queue.ts`
- Create: `apps/worker/src/jobs/report-docx-import.processor.ts`
- Create: `apps/worker/src/jobs/report-docx-import.processor.test.ts`
- Create: `apps/worker/src/jobs/report-docx-import.job.ts`
- Modify: `apps/worker/src/index.ts`

- [ ] **Step 1: Queue producer (web)**

Create `apps/web/src/server/queues/report-docx-import.queue.ts`:

```ts
import { Queue } from 'bullmq';
import { bullmqConnection } from '@/server/redis';

export interface DocxImportJobData {
  importId: string;
  sourceKey: string;
  userId: string;
}

export const reportDocxImportQueue = new Queue<DocxImportJobData>('report-docx-import', {
  connection: bullmqConnection.connection,
  defaultJobOptions: {
    attempts: 3,
    backoff: { type: 'exponential', delay: 2000 },
    removeOnComplete: { age: 24 * 3600 },
    removeOnFail: { age: 7 * 86400 },
  },
});
```

- [ ] **Step 2: Escribir el test del processor (falla)**

Create `apps/worker/src/jobs/report-docx-import.processor.test.ts`:

```ts
import { describe, expect, it, vi, beforeEach } from 'vitest';

vi.mock('./libreoffice', () => ({ convertDocxToPdf: vi.fn() }));
vi.mock('../storage', () => ({ getFile: vi.fn(), putFile: vi.fn() }));
vi.mock('../prisma', () => ({ prisma: { reportDocumentImport: { update: vi.fn().mockResolvedValue({}) } } }));
vi.mock('../ws/hub', () => ({ hub: { emit: vi.fn() } }));

import { convertDocxToPdf } from './libreoffice';
import { getFile, putFile } from '../storage';
import { prisma } from '../prisma';
import { hub } from '../ws/hub';
import { processDocxImport } from './report-docx-import.processor';
import { Readable } from 'node:stream';

function job() {
  return { id: 'job-1', data: { importId: 'imp-1', sourceKey: 'imports/imp-1/source.docx', userId: 'u1' } } as never;
}

beforeEach(() => {
  vi.clearAllMocks();
  vi.mocked(getFile).mockResolvedValue(Readable.from([Buffer.from('docx')]));
  vi.mocked(convertDocxToPdf).mockResolvedValue(Buffer.from('%PDF-1.4'));
  vi.mocked(putFile).mockResolvedValue(undefined);
});

describe('processDocxImport', () => {
  it('downloads, converts, uploads the PDF, marks converted, and emits job:done', async () => {
    await processDocxImport(job());
    expect(getFile).toHaveBeenCalledWith('imports/imp-1/source.docx');
    expect(convertDocxToPdf).toHaveBeenCalled();
    expect(putFile).toHaveBeenCalledWith('imports/imp-1/converted.pdf', expect.any(Buffer), 'application/pdf');
    const upd = vi.mocked(prisma.reportDocumentImport.update).mock.calls[0]![0];
    expect(upd.data).toMatchObject({ status: 'converted', pdfKey: 'imports/imp-1/converted.pdf' });
    expect(hub.emit).toHaveBeenCalledWith('user:u1', 'job:done', expect.objectContaining({ jobId: 'job-1', result: { importId: 'imp-1' } }));
  });

  it('marks failed + emits job:error + rethrows on conversion failure', async () => {
    vi.mocked(convertDocxToPdf).mockRejectedValue(new Error('soffice boom'));
    await expect(processDocxImport(job())).rejects.toThrow();
    expect(prisma.reportDocumentImport.update).toHaveBeenCalledWith(expect.objectContaining({ data: expect.objectContaining({ status: 'failed' }) }));
    expect(hub.emit).toHaveBeenCalledWith('user:u1', 'job:error', expect.objectContaining({ jobId: 'job-1' }));
  });
});
```

- [ ] **Step 3: Correr y ver que falla**

Run: `$env:TEMP='D:\Temp'; $env:TMP='D:\Temp'; pnpm --filter @ga10/worker test src/jobs/report-docx-import.processor.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 4: Implementar el processor**

Create `apps/worker/src/jobs/report-docx-import.processor.ts`:

```ts
import type { Job } from 'bullmq';
import { Readable } from 'node:stream';
import { getFile, putFile } from '../storage';
import { prisma } from '../prisma';
import { hub } from '../ws/hub';
import { logger } from '../logger';
import { convertDocxToPdf } from './libreoffice';

export interface DocxImportJobData {
  importId: string;
  sourceKey: string;
  userId: string;
}

async function streamToBuffer(stream: Readable): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of stream) {
    chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array));
  }
  return Buffer.concat(chunks);
}

/** DOCX→PDF conversion step. The AI/vision runs later in WEB (recognizePdfToSpec)
 *  on the produced PDF — the worker never calls the LLM (§19 stays in web). */
export async function processDocxImport(job: Job<DocxImportJobData>): Promise<void> {
  const { importId, sourceKey, userId } = job.data;
  const channel = `user:${userId}`;
  try {
    await job.updateProgress(10);
    const docx = await streamToBuffer(await getFile(sourceKey));
    const pdf = await convertDocxToPdf(docx);
    const pdfKey = `imports/${importId}/converted.pdf`;
    await putFile(pdfKey, pdf, 'application/pdf');
    await prisma.reportDocumentImport.update({
      where: { id: importId },
      data: { status: 'converted', pdfKey, updatedAt: Date.now() / 1000 },
    });
    await job.updateProgress(100);
    hub.emit(channel, 'job:done', { jobId: job.id, type: 'report-docx-import', result: { importId } });
  } catch (err) {
    logger.error({ err, importId }, 'docx-import conversion failed');
    await prisma.reportDocumentImport
      .update({ where: { id: importId }, data: { status: 'failed', errorMessage: err instanceof Error ? err.message : 'conversion_failed', updatedAt: Date.now() / 1000 } })
      .catch(() => undefined);
    hub.emit(channel, 'job:error', { jobId: job.id, type: 'report-docx-import', error: 'conversion_failed' });
    throw err; // let BullMQ record the failure / retry
  }
}
```

- [ ] **Step 5: Correr y ver que pasa**

Run: `$env:TEMP='D:\Temp'; $env:TMP='D:\Temp'; pnpm --filter @ga10/worker test src/jobs/report-docx-import.processor.test.ts`
Expected: PASS (2 tests).

- [ ] **Step 6: Worker wiring (`.job.ts`) + registro**

Create `apps/worker/src/jobs/report-docx-import.job.ts`:

```ts
import { Worker } from 'bullmq';
import { redis } from '../redis';
import { logger } from '../logger';
import { processDocxImport, type DocxImportJobData } from './report-docx-import.processor';

export const reportDocxImportWorker = new Worker<DocxImportJobData>(
  'report-docx-import',
  processDocxImport,
  { connection: redis, concurrency: 1 }, // LibreOffice is heavy — keep it serial
);

reportDocxImportWorker.on('failed', (job, err) => {
  logger.error({ err, jobId: job?.id }, 'report-docx-import worker failed');
});
```

In `apps/worker/src/index.ts`: add the import near the other job imports:
```ts
import { reportDocxImportWorker } from './jobs/report-docx-import.job';
```
And add `reportDocxImportWorker.close()` to the `Promise.all([...])` array inside `shutdown(...)` (next to the other `*.close()` calls).

- [ ] **Step 7: Typecheck (both apps) + commit**

```bash
$env:TEMP='D:\Temp'; $env:TMP='D:\Temp'; pnpm --filter @ga10/worker exec tsc --noEmit
$env:TEMP='D:\Temp'; $env:TMP='D:\Temp'; pnpm --filter @ga10/web exec tsc --noEmit
git add apps/web/src/server/queues/report-docx-import.queue.ts apps/worker/src/jobs/report-docx-import.processor.ts apps/worker/src/jobs/report-docx-import.processor.test.ts apps/worker/src/jobs/report-docx-import.job.ts apps/worker/src/index.ts
git commit -m "feat(reports): docx-import queue + worker (DOCX->PDF, async)"
```

---

## Task 4: Worker Dockerfile — LibreOffice — DEPLOY-VERIFIED

> ⚠️ No se puede construir/verificar el Docker en este entorno. El cambio se commitea y se verifica al construir la imagen del worker en deploy.

**Files:**
- Modify: `apps/worker/Dockerfile`

- [ ] **Step 1: Añadir LibreOffice + fuentes al runner stage**

In `apps/worker/Dockerfile`, find the runner stage's `apk add --no-cache` block (currently installs `tesseract-ocr`, `tesseract-ocr-data-eng`, `tesseract-ocr-data-spa`, `libc6-compat`). Add LibreOffice (Writer subset is enough for DOCX→PDF) + fonts:

```dockerfile
RUN apk add --no-cache \
    tesseract-ocr \
    tesseract-ocr-data-eng \
    tesseract-ocr-data-spa \
    libc6-compat \
    libreoffice \
    ttf-dejavu \
    font-noto
```

(If Alpine's `libreoffice` meta is too large for the image budget, `libreoffice-writer` is the minimal subset for DOCX→PDF — try the meta first; document if you switch.)

- [ ] **Step 2: Asegurar un HOME/profile escribible para el user no-root**

The worker runs as non-root (uid 1001). LibreOffice needs a writable profile dir. `convertDocxToPdf` already passes `-env:UserInstallation=file://<tmp>/lo`, which handles this per-invocation. As a belt-and-suspenders, ensure `HOME` is writable — if the Dockerfile doesn't already set it, add near the runner `USER worker` line:

```dockerfile
ENV HOME=/tmp
```

(Only add if not already set. Do not change the existing `USER`/`WORKDIR`/`CMD`.)

- [ ] **Step 3: Commit (no build here)**

```bash
git add apps/worker/Dockerfile
git commit -m "build(reports): install LibreOffice + fonts in worker image for DOCX conversion"
```

Report explicitly that the Docker build is DEPLOY-VERIFIED (not built in this environment), and note the expected image-size increase (~300-500MB).

---

## Task 5: Upload route — DOCX → async

**Files:**
- Modify: `apps/web/src/app/api/reports/ai/import-document/route.ts`
- Modify: `apps/web/src/app/api/reports/ai/import-document/route.test.ts`

- [ ] **Step 1: Tests (fallan)**

In `apps/web/src/app/api/reports/ai/import-document/route.test.ts`, replace the existing "rejects DOCX as not-yet-supported (F2b)" test with the async-path test, and add mocks. At the top, add mocks for the queue + storage + prisma used by the docx branch:

```ts
vi.mock('@/server/queues/report-docx-import.queue', () => ({ reportDocxImportQueue: { add: vi.fn().mockResolvedValue({ id: 'job-9' }) } }));
vi.mock('@/server/storage', () => ({ storage: { put: vi.fn().mockResolvedValue({ key: 'k', etag: 'e' }) } }));
```

The `ctx` double must expose `prisma.reportDocumentImport.create/update`. Extend the existing `ctx` in this file (or the docx test) to include:
```ts
const ctx = { user: { id: 'u1' }, prisma: { reportDocumentImport: { create: vi.fn().mockResolvedValue({ id: 'imp-9' }), update: vi.fn().mockResolvedValue({}) } } } as never;
```

Add the test:
```ts
  it('routes DOCX to the async worker pipeline (202 + importId/jobId)', async () => {
    const { Document, Packer, Paragraph, TextRun } = await import('docx');
    const d = new Document({ sections: [{ children: [new Paragraph({ children: [new TextRun('x')] })] }] });
    const docx = await Packer.toBuffer(d);
    const fd = new FormData();
    fd.set('file', new File([new Uint8Array(docx)], 'r.docx', { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' }));
    const req = new Request('http://localhost/x', { method: 'POST', body: fd });
    const res = await handleImportDocument({ req, ctx, claims });
    expect(res.status).toBe(202);
    const body = await res.json();
    expect(body).toMatchObject({ async: true, importId: expect.any(String), jobId: 'job-9' });
  });
```

(Keep the image + pdf + magic-byte + no-file tests. The two-fn service mock from F2a stays.)

- [ ] **Step 2: Correr y ver que falla**

Run: `$env:TEMP='D:\Temp'; $env:TMP='D:\Temp'; pnpm --filter @ga10/web test src/app/api/reports/ai/import-document/route.test.ts`
Expected: FAIL — DOCX currently returns 400.

- [ ] **Step 3: Implementar la rama async**

In `apps/web/src/app/api/reports/ai/import-document/route.ts`:

(a) Add imports + the DOCX mime + magic-byte helper:
```ts
import { storage } from '@/server/storage';
import { reportDocxImportQueue } from '@/server/queues/report-docx-import.queue';

const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
```

(b) Add a docx detector (handle the file-type zip fallback like F1's note):
```ts
function isDocx(ft: { mime: string } | undefined, buffer: Buffer, fileName: string): boolean {
  if (ft?.mime === DOCX_MIME) return true;
  return (
    ft?.mime === 'application/zip' &&
    fileName.toLowerCase().endsWith('.docx') &&
    buffer[0] === 0x50 && buffer[1] === 0x4b && buffer[2] === 0x03 && buffer[3] === 0x04
  );
}
```

(c) Change the validation/dispatch. After computing `buffer` + `ft`, BEFORE the image/pdf allow-list check, handle docx:
```ts
  const fileName = (blob as File).name ?? '';
  if (isDocx(ft, buffer, fileName)) {
    const c = ctx as RequestContext;
    const importId = crypto.randomUUID();
    const sourceKey = `imports/${importId}/source.docx`;
    await storage.put(sourceKey, buffer, DOCX_MIME);
    await c.prisma.reportDocumentImport.create({
      data: { id: importId, ownerId: claims.sub, status: 'converting', format: 'docx', sourceKey, updatedAt: Date.now() / 1000 },
    });
    const job = await reportDocxImportQueue.add('convert', { importId, sourceKey, userId: claims.sub });
    await c.prisma.reportDocumentImport.update({ where: { id: importId }, data: { jobId: job.id ?? null } });
    return json({ async: true, importId, jobId: job.id }, 202);
  }

  // image/pdf allow-list (unchanged from F2a)
  if (!ft || (!IMAGE_MIME.has(ft.mime) && ft.mime !== PDF_MIME)) {
    return error(400, 'invalid_file', { allowed: [...IMAGE_MIME, PDF_MIME, DOCX_MIME] });
  }
  // ... existing pdf/image dispatch try/catch ...
```

Keep the `file_required` + size guards above unchanged. `claims.sub` is available (handler receives `claims`).

- [ ] **Step 4: Correr y ver que pasa**

Run: `$env:TEMP='D:\Temp'; $env:TMP='D:\Temp'; pnpm --filter @ga10/web test src/app/api/reports/ai/import-document/route.test.ts`
Expected: PASS (image, pdf, docx-async, magic-byte, no-file).

- [ ] **Step 5: Typecheck + commit**

```bash
$env:TEMP='D:\Temp'; $env:TMP='D:\Temp'; pnpm --filter @ga10/web exec tsc --noEmit
git commit -am "feat(reports): import-document route enqueues DOCX async conversion (202)"
```

---

## Task 6: Route `recognize-converted` (visión sobre el PDF + cleanup)

**Files:**
- Create: `apps/web/src/app/api/reports/ai/import-document/recognize-converted/route.ts`
- Create: `apps/web/src/app/api/reports/ai/import-document/recognize-converted/route.test.ts`

- [ ] **Step 1: Tests (fallan)**

Create `apps/web/src/app/api/reports/ai/import-document/recognize-converted/route.test.ts`:

```ts
import { describe, expect, it, vi, beforeEach } from 'vitest';
import { Readable } from 'node:stream';

vi.mock('@/server/services/report-import.service', () => ({ recognizePdfToSpec: vi.fn() }));
vi.mock('@/server/storage', () => ({ storage: { get: vi.fn(), delete: vi.fn().mockResolvedValue(undefined) } }));

import * as svc from '@/server/services/report-import.service';
import { storage } from '@/server/storage';
import { handleRecognizeConverted } from './route';

const spec = { pages: [{ size: 'A4', orientation: 'portrait', blocks: [] }], palette: { primary: '#000', secondary: '#666', background: '#fff' }, fontFamily: 'sans-serif', detectedVariables: [] };

function ctx(row: unknown) {
  return { user: { id: 'u1' }, prisma: { reportDocumentImport: { findFirst: vi.fn().mockResolvedValue(row), update: vi.fn().mockResolvedValue({}) } } } as never;
}
function req(body: unknown) { return new Request('http://localhost/x', { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(body) }); }

beforeEach(() => { vi.clearAllMocks(); vi.mocked(storage.get).mockResolvedValue(Readable.from([Buffer.from('%PDF')])); vi.mocked(svc.recognizePdfToSpec).mockResolvedValue(spec as never); });

describe('POST recognize-converted', () => {
  it('runs vision on the converted PDF and returns the spec', async () => {
    const c = ctx({ id: 'imp-1', ownerId: 'u1', status: 'converted', pdfKey: 'imports/imp-1/converted.pdf', sourceKey: 'imports/imp-1/source.docx' });
    const res = await handleRecognizeConverted({ req: req({ importId: 'imp-1' }), ctx: c, claims: { sub: 'u1' } });
    expect(res.status).toBe(200);
    expect(await res.json()).toEqual({ spec });
    expect(svc.recognizePdfToSpec).toHaveBeenCalled();
    expect(storage.delete).toHaveBeenCalledTimes(2); // source + pdf cleaned up
  });

  it('404 when the import row is missing or not owned by the user', async () => {
    const res = await handleRecognizeConverted({ req: req({ importId: 'imp-x' }), ctx: ctx(null), claims: { sub: 'u1' } });
    expect(res.status).toBe(404);
  });

  it('409 when not yet converted', async () => {
    const c = ctx({ id: 'imp-1', ownerId: 'u1', status: 'converting', pdfKey: null, sourceKey: 'imports/imp-1/source.docx' });
    const res = await handleRecognizeConverted({ req: req({ importId: 'imp-1' }), ctx: c, claims: { sub: 'u1' } });
    expect(res.status).toBe(409);
  });
});
```

- [ ] **Step 2: Correr y ver que falla**

Run: `$env:TEMP='D:\Temp'; $env:TMP='D:\Temp'; pnpm --filter @ga10/web test src/app/api/reports/ai/import-document/recognize-converted/route.test.ts`
Expected: FAIL — module not found.

- [ ] **Step 3: Implementar el route**

Create `apps/web/src/app/api/reports/ai/import-document/recognize-converted/route.ts`:

```ts
import { z } from 'zod';
import { Readable } from 'node:stream';
import { withAuth } from '@/server/http/with-auth';
import { json, error } from '@/server/http/response';
import { HttpError } from '@/server/http/errors';
import type { RequestContext } from '@/server/http/context';
import type { AccessClaims } from '@/server/auth/jwt';
import { storage } from '@/server/storage';
import { recognizePdfToSpec } from '@/server/services/report-import.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const bodySchema = z.object({ importId: z.string().min(1).max(50) }).strict();

async function streamToBuffer(stream: Readable): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array));
  return Buffer.concat(chunks);
}

export async function handleRecognizeConverted(
  { req, ctx, claims }: { req: Request; ctx: RequestContext; claims: AccessClaims | { sub: string } },
): Promise<Response> {
  const parsed = bodySchema.safeParse(await req.json().catch(() => null));
  if (!parsed.success) return error(400, 'invalid_body', parsed.error.flatten());

  // Ownership: server-owned mapping importId -> pdfKey, scoped to the user.
  const row = await ctx.prisma.reportDocumentImport.findFirst({ where: { id: parsed.data.importId, ownerId: claims.sub } });
  if (!row || !row.pdfKey) return error(404, 'import_not_found');
  if (row.status !== 'converted') return error(409, 'not_ready');

  try {
    const pdf = await streamToBuffer(await storage.get(row.pdfKey));
    const spec = await recognizePdfToSpec(ctx, pdf);
    await ctx.prisma.reportDocumentImport.update({
      where: { id: row.id },
      data: { status: 'recognized', specJson: spec as unknown as Parameters<typeof ctx.prisma.reportDocumentImport.update>[0]['data']['specJson'], updatedAt: Date.now() / 1000 },
    });
    // Best-effort cleanup of the transient S3 objects.
    await storage.delete(row.sourceKey).catch(() => undefined);
    await storage.delete(row.pdfKey).catch(() => undefined);
    return json({ spec });
  } catch (err) {
    if (err instanceof HttpError) {
      return error(err.status, err.code, process.env.NODE_ENV !== 'production' ? err.details : undefined);
    }
    const msg = err instanceof Error ? err.message : 'recognition_failed';
    return error(502, 'recognition_failed', process.env.NODE_ENV !== 'production' ? msg : undefined);
  }
}

export const POST = withAuth(async ({ req, ctx, claims }) => handleRecognizeConverted({ req, ctx, claims }), { csrf: true, roles: [] });
```

- [ ] **Step 4: Correr y ver que pasa**

Run: `$env:TEMP='D:\Temp'; $env:TMP='D:\Temp'; pnpm --filter @ga10/web test src/app/api/reports/ai/import-document/recognize-converted/route.test.ts`
Expected: PASS (3 tests).

- [ ] **Step 5: Typecheck + commit**

```bash
$env:TEMP='D:\Temp'; $env:TMP='D:\Temp'; pnpm --filter @ga10/web exec tsc --noEmit
git add apps/web/src/app/api/reports/ai/import-document/recognize-converted
git commit -m "feat(reports): recognize-converted route (vision on worker-produced PDF + S3 cleanup)"
```

---

## Task 7: Cliente — rama async en `useDocumentImport`

**Files:**
- Modify: `apps/web/src/components/reports/designer/copilot/useDocumentImport.ts`
- Modify: `apps/web/src/components/reports/designer/copilot/useDocumentImport.test.ts`
- Modify: `apps/web/messages/en.json` (+ sync)

- [ ] **Step 1: i18n string**

In `apps/web/messages/en.json`, add to the `reports.docImport` namespace a `"converting": "Converting document…"` key. Run `$env:TEMP='D:\Temp'; $env:TMP='D:\Temp'; pnpm --filter @ga10/web i18n:sync` to propagate `[TODO]` stubs to the other 6 locales.

- [ ] **Step 2: Test del flujo async (falla)**

In `apps/web/src/components/reports/designer/copilot/useDocumentImport.test.ts`, add a test for the async DOCX path. The hook subscribes via `useWebSocket`; mock it to capture `onMessage` and let the test fire a `job:done` event. Add at the top:

```ts
let wsOnMessage: ((event: string, payload: unknown) => void) | undefined;
vi.mock('@/hooks/useWebSocket', () => ({
  useWebSocket: (opts?: { onMessage?: (e: string, p: unknown) => void }) => { wsOnMessage = opts?.onMessage; return { connected: true, status: 'connected', lastMessage: null }; },
}));
```

Add the test:

```ts
  it('handles the async DOCX path: analyze -> converting -> ws job:done -> recognize -> review', async () => {
    vi.stubGlobal('fetch', vi.fn()
      .mockResolvedValueOnce({ ok: true, status: 202, json: async () => ({ async: true, importId: 'imp-1', jobId: 'job-1' }) }) // import-document
      .mockResolvedValueOnce({ ok: true, json: async () => ({ spec: SPEC }) }), // recognize-converted
    );
    const { result } = renderHook(() => useDocumentImport());
    const docx = new File([new Uint8Array([1])], 'r.docx', { type: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document' });
    await act(async () => { await result.current.analyze(docx); });
    await waitFor(() => expect(result.current.status).toBe('converting'));
    // Simulate the worker finishing:
    await act(async () => { wsOnMessage?.('job:done', { jobId: 'job-1', result: { importId: 'imp-1' } }); });
    await waitFor(() => expect(result.current.status).toBe('review'));
    expect(result.current.spec?.pages[0]?.blocks).toHaveLength(SPEC.pages[0].blocks.length);
  });
```

(Reuse the existing `SPEC` fixture. The existing sync image/pdf tests stay green — for them, `analyze` gets a `{ spec }` body and goes straight to `review`.)

- [ ] **Step 3: Correr y ver que falla**

Run: `$env:TEMP='D:\Temp'; $env:TMP='D:\Temp'; pnpm --filter @ga10/web test src/components/reports/designer/copilot/useDocumentImport.test.ts`
Expected: FAIL — `converting` status / async branch not implemented.

- [ ] **Step 4: Implementar la rama async**

Edit `apps/web/src/components/reports/designer/copilot/useDocumentImport.ts`:

(a) Add `'converting'` to the `ImportStatus` union.

(b) Import the ws hook + add refs/state for the pending import:
```ts
import { useRef } from 'react';
import { useWebSocket } from '@/hooks/useWebSocket';
```

(c) Inside the hook, track the pending job and recognize on ws completion. Add:
```ts
  const pendingRef = useRef<{ jobId: string; importId: string } | null>(null);

  const recognizeConverted = useCallback(async (importId: string) => {
    try {
      const res = await fetch('/api/reports/ai/import-document/recognize-converted', {
        method: 'POST', credentials: 'include', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ importId }),
      });
      if (!res.ok) {
        const b = (await res.json().catch(() => ({}))) as { error?: { code?: string } };
        throw new Error(b.error?.code ?? `error_${res.status}`);
      }
      const data = (await res.json()) as { spec: RecognizedSpec };
      setSpec(data.spec);
      setStatus('review');
    } catch (err) {
      setErrorCode(err instanceof Error ? err.message : 'error');
      setStatus('error');
    }
  }, []);

  useWebSocket({
    onMessage: (event, payload) => {
      const p = pendingRef.current;
      if (!p) return;
      const data = payload as { jobId?: string };
      if (data?.jobId !== p.jobId) return;
      if (event === 'job:done') { pendingRef.current = null; void recognizeConverted(p.importId); }
      else if (event === 'job:error') { pendingRef.current = null; setErrorCode('conversion_failed'); setStatus('error'); }
    },
  });
```

(d) Update `analyze` to handle the two response shapes (sync `{spec}` vs async `{async,importId,jobId}`):
```ts
      const data = (await res.json()) as { spec?: RecognizedSpec; async?: boolean; importId?: string; jobId?: string };
      if (data.async && data.importId && data.jobId) {
        pendingRef.current = { jobId: data.jobId, importId: data.importId };
        setStatus('converting');
        return;
      }
      if (data.spec) { setSpec(data.spec); setStatus('review'); return; }
      throw new Error('bad_response');
```

(e) `reset()` should also clear `pendingRef.current = null`.

(Keep `deleteBlock`/`setBlockType`/`generate` unchanged. `busy`/panel logic: the panel only renders on `review`/`generating`; `converting` shows nothing new beyond the attach spinner — the CopilotCommandBox attach button already disables on non-idle analyze; optionally surface `converting` via the existing analyzing spinner. For v1, treating `converting` like `analyzing` in the CopilotCommandBox attach-button disabled check is enough — verify the button stays disabled during `converting` too.)

- [ ] **Step 5: Correr y ver que pasa**

Run: `$env:TEMP='D:\Temp'; $env:TMP='D:\Temp'; pnpm --filter @ga10/web test src/components/reports/designer/copilot/useDocumentImport.test.ts`
Expected: PASS (existing sync tests + new async test).

- [ ] **Step 6: Disable attach during `converting` (CopilotCommandBox)**

In `apps/web/src/components/reports/designer/copilot/CopilotCommandBox.tsx`, the attach button disabled condition is currently `loading || di.status === 'analyzing' || di.status === 'generating'`. Add `|| di.status === 'converting'`:
```tsx
disabled={loading || di.status === 'analyzing' || di.status === 'converting' || di.status === 'generating'}
```
Also update the attach spinner condition to spin during `converting` too if desired (optional): `icon={di.status === 'analyzing' || di.status === 'converting' ? 'pi pi-spin pi-spinner' : 'pi pi-paperclip'}`.

- [ ] **Step 7: Typecheck + commit**

```bash
$env:TEMP='D:\Temp'; $env:TMP='D:\Temp'; pnpm --filter @ga10/web test src/components/reports/designer/copilot
$env:TEMP='D:\Temp'; $env:TMP='D:\Temp'; pnpm --filter @ga10/web exec tsc --noEmit
git add apps/web/src/components/reports/designer/copilot/useDocumentImport.ts apps/web/src/components/reports/designer/copilot/useDocumentImport.test.ts apps/web/src/components/reports/designer/copilot/CopilotCommandBox.tsx apps/web/messages
git commit -m "feat(reports): async DOCX branch in useDocumentImport (ws -> recognize-converted)"
```

---

## Task 8: Cliente `accept` DOCX + gate de verificación + docs

**Files:**
- Modify: `apps/web/src/components/reports/designer/copilot/CopilotCommandBox.tsx`
- Modify: `docs/superpowers/specs/2026-06-03-reports-document-import-to-template-design.md`

- [ ] **Step 1: `accept` DOCX**

In `apps/web/src/components/reports/designer/copilot/CopilotCommandBox.tsx`, extend the file input `accept` (currently ends with `,application/pdf`) to also include DOCX:
```tsx
accept="image/png,image/jpeg,image/webp,image/gif,application/pdf,.docx,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
```

- [ ] **Step 2: Workspace typecheck**

Run: `$env:TEMP='D:\Temp'; $env:TMP='D:\Temp'; pnpm -w typecheck`
Expected: `apps/web` + `apps/worker` (the F2b parts) compile. NOTE the KNOWN pre-existing `apps/worker` failure in `embedding.ts`/`bug-report-ai.job.ts` is unrelated — record verbatim, do not fix. Any error in an F2b file → fix minimally or report BLOCKED.

- [ ] **Step 3: Lint**

Run: `$env:TEMP='D:\Temp'; $env:TMP='D:\Temp'; pnpm --filter @ga10/web lint` and `$env:TEMP='D:\Temp'; $env:TMP='D:\Temp'; pnpm --filter @ga10/worker lint`
Expected: 0 ERRORS in F2b files (style warnings ok). Fix our errors minimally; unrelated pre-existing out of scope.

- [ ] **Step 4: Run the F2b + import suites**

Run:
```
$env:TEMP='D:\Temp'; $env:TMP='D:\Temp'; pnpm --filter @ga10/worker test src/jobs/libreoffice.test.ts src/jobs/report-docx-import.processor.test.ts
$env:TEMP='D:\Temp'; $env:TMP='D:\Temp'; pnpm --filter @ga10/web test src/server/reports/import src/server/services/report-import.service.test.ts src/app/api/reports/ai/import-document src/components/reports/designer/copilot
```
Expected: all green.

- [ ] **Step 5: Marcar F2b en el spec**

In `docs/superpowers/specs/2026-06-03-reports-document-import-to-template-design.md`, "Plan incremental", within the `F2` bullet, prefix the `- **F2b — DOCX (async worker):**` sub-bullet with `✅ ` and append ` (implementado — ver docs/superpowers/plans/2026-06-03-reports-document-import-f2b-docx.md; conversión LibreOffice + Docker verificados en deploy)`.

- [ ] **Step 6: Commit final**

```bash
git add apps/web/src/components/reports/designer/copilot/CopilotCommandBox.tsx docs/superpowers/specs/2026-06-03-reports-document-import-to-template-design.md
git commit -m "feat(reports): accept DOCX in the AI Assistant + mark F2b complete"
```

---

## Verificación en deploy (fuera de este entorno)

Estos puntos NO se pueden verificar en el dev box Windows; checklist para el deploy (worker Linux/Docker con LibreOffice):
1. Construir la imagen del worker → confirmar que `apk add libreoffice` resuelve y la imagen levanta.
2. `soffice --headless --convert-to pdf` funciona como user no-root (profile en `/tmp`).
3. Subir un .docx real por el AI Assistant → fila `report_document_import` pasa `converting → converted`; ws `job:done`; `recognize-converted` devuelve el spec; los objetos S3 `imports/<id>/*` se borran.
4. Latencia del cold-start de LibreOffice (~2-5s la primera vez por contenedor).
5. Tamaño de imagen del worker (+300-500MB) dentro del presupuesto.

## Notas de riesgo

- **LibreOffice no testeable localmente:** `convertDocxToPdf` y el Dockerfile son deploy-verified; los tests usan mocks (orquestación + args de soffice).
- **Limpieza S3:** `recognize-converted` borra source+pdf en el happy path. Si el usuario nunca llama recognize (abandona), los objetos quedan → considerar un sweep de retención (precedente `apps/worker/src/scheduler/retention.ts`) en una fase posterior.
- **Cliente single-import:** `pendingRef` asume un import async a la vez (el AI Assistant procesa un archivo por vez). Suficiente para v1.
- **§19:** la IA sigue 100% en web (`recognize-converted` → `recognizePdfToSpec` → provider-policy + `ai_prompt_log`); el worker nunca llama al LLM.
