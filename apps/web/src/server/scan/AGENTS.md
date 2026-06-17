# AGENTS.md — apps/web/src/server/scan

Pluggable virus-scanning and magic-byte validation for the Library Direct File
Upload feature.

## Files

- `types.ts` — `FileScanner` interface + `ScanResult` (the Wave-0 contract; do not edit).
- `env.ts` — Zod-validated `FILE_SCANNER` (`clamav` | `stub`, default `stub`), `CLAMAV_HOST`, `CLAMAV_PORT`.
- `stub.ts` — `StubScanner`: no external dependency; flags the EICAR test pattern. Dev/test/CI.
- `clamav.ts` — `ClamAvScanner`: streams to a ClamAV daemon over TCP (`clamdjs`, port 3310). Prod.
- `clamdjs.d.ts` — ambient types for `clamdjs` (the package ships none).
- `magic-bytes.ts` — `validateMagicBytes(buf, declaredMime, declaredType)`: synchronous content-spoof check via `file-type`.
- `index.ts` — exports the env-selected `scanner` singleton + re-exports `validateMagicBytes`.

## Public surface

```typescript
import { scanner, validateMagicBytes } from '@/server/scan';

const result = await scanner.scanStream(stream);     // { status, signature? }
const magic = await validateMagicBytes(buf, mime, type); // { ok, detectedMime?, reason? }
```

## Conventions

- Server-only. Never import from a `'use client'` component.
- Call sites depend only on the `FileScanner` interface — never on a concrete
  scanner. No `if (env)` branching at call sites; selection is in `index.ts`.
- `clamav.ts` and `stub.ts` have the **same shape** — adding a third scanner
  means another `FileScanner` class and one branch in `index.ts`, nothing else.
- The async virus scan runs in the worker (`apps/worker/src/jobs/library-scan.job.ts`),
  which carries its own self-contained copy of the scanner adapter (`apps/worker/src/scan.ts`)
  per the `apps/*` isolation rule — keep the two in sync.

## Call sites

| Feature | Where | When | Verdict handling |
|---|---|---|---|
| Library upload | `apps/worker/src/jobs/library-scan.job.ts` | async, after upload | sets `library.scanStatus` + audit + WS notify |
| Reports doc-import (image/PDF) | `app/api/reports/ai/import-document/route.ts` | **inline** `scanBuffer`, after magic-byte check, before vision | INFECTED → `422 file_infected` (recognition never runs) |
| Reports doc-import (DOCX) | `apps/worker/src/jobs/report-docx-import.processor.ts` | inline `scanBuffer`, before LibreOffice | INFECTED → import `status: failed`, `errorMessage: 'infected'`, `job:error`; returns WITHOUT throwing (terminal, no BullMQ retry) |

## Scanner selection

| `FILE_SCANNER` | Implementation | Needs |
|---|---|---|
| `stub` (default) | `StubScanner` | nothing — flags EICAR by name or content |
| `clamav` | `ClamAvScanner` | the `clamav` docker-compose service on `CLAMAV_HOST:CLAMAV_PORT` |
