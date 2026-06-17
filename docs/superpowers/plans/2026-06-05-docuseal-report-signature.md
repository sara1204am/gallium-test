# DocuSeal External Report Signature — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** When a report template has `requiresDocusealSignature` enabled, the worker creates a DocuSeal signature request after rendering the PDF, the user signs via an in-app modal, and an HMAC-verified webhook stores the signed PDF + audit log in MinIO and updates a dedicated `ReportSignature` record — all without ever breaking the existing PDF generation or the internal PKI flow.

**Architecture:**
- **Worker creates the submission** (it owns the freshly rendered PDF bytes and its own Prisma/storage/WS hub). DocuSeal SDK lives in `apps/worker`. The submission step is fully wrapped in try/catch — a DocuSeal failure marks the signature `failed` but leaves the report `done`.
- **Web handles the webhook + status query + UI.** The webhook route (public, HMAC-validated) downloads the signed PDF/audit log, uploads them to MinIO, and updates the `ReportSignature` row.
- **Realtime via the existing Redis→hub bridge.** The web app cannot emit WS directly (the `ws` server lives in the worker). The worker emits `report:signature` directly on creation; the web webhook **publishes to Redis** (`report:signature:{userId}`) and a new worker subscriber forwards it to `hub.emit('user:{userId}', 'report:signature', …)` — exactly mirroring `apps/worker/src/channels/theme-broadcast.ts`. The modal also polls a status endpoint as a fallback.
- **Separate from internal PKI.** `requiresSignature` (PKI) is untouched; `requiresDocusealSignature` is a new, independent flag. `SignatureElement.tsx` is not touched.

**Tech Stack:** Next.js 15 (App Router, route handlers), BullMQ worker (Node), Prisma + PostgreSQL, MinIO/S3 (`@aws-sdk/client-s3`), raw `ws` + Redis pub/sub, `@docuseal/api`, PrimeReact, next-intl, Vitest + Playwright.

**Reference design:** `docs/superpowers/specs/2026-06-04-docuseal-report-signature-design.md`. Port reference: `D:\Tutator\zn45-backend-demo` (`@docuseal/api`) and `D:\Tutator\zn45-frontend-demo` (`zn45-docuseal-log-modal`).

---

## Key Conventions (read before starting)

- **Test runner:** Vitest. Web: `pnpm --filter @ga10/web test <path>`. Worker: `pnpm --filter @ga10/worker test <path>`. Typecheck: `pnpm --filter @ga10/web typecheck`. Lint: `pnpm --filter @ga10/web lint` (Biome). e2e: `pnpm --filter @ga10/web test:e2e <spec>`.
- **No `any`.** If unavoidable, `// AI: any allowed because <reason>`.
- **All user-visible strings via `useTranslations()`** — no hardcoded UI text.
- **Server-only code** lives under `src/server/*` and must not import from `src/lib/*` (client). Route handlers stay thin; business logic in the service.
- **Zod-validate all route input** (`.strict()` where practical), per `.claude/rules/security.md`.
- **Prisma style (match existing models):** `id String @id @default(uuid()) @db.VarChar(50)`, snake_case `@map`, explicit `@@map`, `@@index`.
- **Commit after each task** with a `feat(reports):` / `chore(reports):` style message.

### API route URL decision

The design draft wrote `GET /api/reports/[generatedReportId]/signature`. A dynamic segment **directly** under `api/reports/` collides conceptually with the many static siblings (`generate`, `download`, `status`, …). We standardize on the unambiguous, sibling-safe path used by `download/[jobId]`:

> **`GET /api/reports/signature/[generatedReportId]`**

We control both ends (the modal is the only caller), so this is a safe deviation. Use this path consistently.

---

## File Structure

**New files:**
- `apps/worker/src/jobs/docuseal/client.ts` — thin `@docuseal/api` wrapper (configure + `createSubmissionFromPdf`).
- `apps/worker/src/jobs/docuseal/submit.ts` — `createSignatureForReport()` orchestration (called by the job; self-contained try/catch).
- `apps/worker/src/jobs/docuseal/submit.test.ts` — unit tests (client mocked).
- `apps/worker/src/channels/signature-broadcast.ts` — Redis `report:signature:*` → `hub.emit`.
- `apps/web/src/server/reports/docuseal/webhook-verify.ts` — HMAC verification.
- `apps/web/src/server/reports/docuseal/webhook-verify.test.ts`
- `apps/web/src/server/reports/docuseal/service.ts` — `handleWebhook()`, `getSignatureStatus()`.
- `apps/web/src/server/reports/docuseal/service.test.ts`
- `apps/web/src/server/reports/docuseal/types.ts` — shared zod schema + types for the webhook payload.
- `apps/web/src/app/api/reports/docuseal/webhook/route.ts`
- `apps/web/src/app/api/reports/docuseal/webhook/route.test.ts`
- `apps/web/src/app/api/reports/signature/[generatedReportId]/route.ts`
- `apps/web/src/app/api/reports/signature/[generatedReportId]/route.test.ts`
- `apps/web/src/app/[locale]/reports/signature-completed/page.tsx`
- `apps/web/src/components/reports/docuseal/DocusealSignatureModal.tsx`
- `apps/web/e2e/reports-docuseal.spec.ts`

**Modified files:**
- `apps/web/prisma/schema.prisma` — `ReportSignature` model + `requiresDocusealSignature` column + `GeneratedReport.signature` back-relation (+ migration).
- `packages/shared/src/types/ws-events.ts` — `ReportSignaturePayload` + `report:signature` event.
- `apps/web/src/server/reports/engine/engine-selector.ts` — force backend on the flag.
- `apps/web/src/app/api/reports/generate/route.ts` — pass `requiresDocusealSignature` to `selectEngine`.
- `apps/worker/src/jobs/report-generate.job.ts` — DocuSeal step after `status='done'`.
- `apps/worker/src/index.ts` — `initSignatureBroadcast()`.
- `apps/worker/src/env.ts` + `apps/web/src/server/env.ts` + `.env.example` — DocuSeal vars.
- `apps/worker/package.json` — add `@docuseal/api`.
- `apps/web/src/app/(dashboard)/reports/designer/[id]/page.tsx` — fetch flag + `saveDocusealSignature` server action.
- `apps/web/src/components/reports/designer/DesignerWorkspace.tsx` + `toolbar/DesignerToolbar.tsx` — settings toggle.
- `apps/web/src/components/reports/viewer/ReportViewer.tsx` — open modal when a signature is pending.
- `apps/web/messages/en.json` (+ `pnpm i18n:sync`) — `reports.docuseal.*`.
- `apps/web/src/server/reports/AGENTS.md` — register `docuseal/` (note: web side).

---

## Task 0: Dependencies & environment variables

**Files:**
- Modify: `apps/worker/package.json`
- Modify: `apps/worker/src/env.ts`
- Modify: `apps/web/src/server/env.ts`
- Modify: `.env.example`

- [ ] **Step 1: Add `@docuseal/api` to the worker**

Run (Windows PowerShell, repo root):
```powershell
pnpm --filter @ga10/worker add @docuseal/api@^1.0.20
```
Expected: `apps/worker/package.json` gains `"@docuseal/api": "^1.0.20"` and lockfile updates.

- [ ] **Step 2: Add DocuSeal vars to the worker env schema**

In `apps/worker/src/env.ts`, add to the zod schema (next to the existing MinIO vars):
```typescript
  DOCUSEAL_API_KEY: z.string().optional(),
  DOCUSEAL_URL: z.string().url().default('https://api.docuseal.com'),
```
(`NEXT_PUBLIC_APP_URL` already exists in the worker env — do not re-add.)

- [ ] **Step 3: Add DocuSeal vars to the web env schema**

In `apps/web/src/server/env.ts`, add to the zod schema (anywhere in the object, e.g. after `NEXT_PUBLIC_APP_URL`):
```typescript
  DOCUSEAL_API_KEY: z.string().optional(),
  DOCUSEAL_URL: z.string().url().default('https://api.docuseal.com'),
  DOCUSEAL_WEBHOOK_SECRET: z.string().optional(),
```

- [ ] **Step 4: Document the vars in `.env.example`**

Append to `.env.example` (after the MinIO block):
```env
# ─── Reports Module — DocuSeal external signature ────────────────────────────
# API key sent as the X-Auth-Token header. Required to create submissions.
DOCUSEAL_API_KEY=
# DocuSeal API base URL (cloud default; self-hosted uses your own URL).
DOCUSEAL_URL=https://api.docuseal.com
# Shared secret for HMAC validation of the inbound webhook (X-Docuseal-Signature).
DOCUSEAL_WEBHOOK_SECRET=
# NOTE: the webhook needs a public URL reachable by DocuSeal. In dev, expose
# the web app via a tunnel (ngrok/cloudflared) and configure that URL + this
# secret in the DocuSeal dashboard.
```

- [ ] **Step 5: Typecheck both apps**

Run:
```powershell
pnpm --filter @ga10/worker typecheck; pnpm --filter @ga10/web typecheck
```
Expected: PASS (no new errors from the env additions).

- [ ] **Step 6: Commit**

```powershell
git add apps/worker/package.json apps/worker/src/env.ts apps/web/src/server/env.ts .env.example pnpm-lock.yaml
git commit -m "chore(reports): add @docuseal/api + DocuSeal env vars"
```

---

## Task 1: Prisma — `ReportSignature` model + template flag + migration

**Files:**
- Modify: `apps/web/prisma/schema.prisma`

- [ ] **Step 1: Add the `requiresDocusealSignature` column to `ReportTemplate`**

In `apps/web/prisma/schema.prisma`, inside `model ReportTemplate`, immediately after the `verifyMode` line, add:
```prisma
  requiresDocusealSignature Boolean @default(false) @map("requires_docuseal_signature")
```

- [ ] **Step 2: Add the `signature` back-relation to `GeneratedReport`**

In `model GeneratedReport`, in the relations block (next to `template ReportTemplate @relation(...)`), add:
```prisma
  signature ReportSignature?
```

- [ ] **Step 3: Add the new `ReportSignature` model**

Add this model after `GeneratedReport` (matching the existing schema style). Note: we use the Prisma-native `@updatedAt` for `updatedAt` (cleaner than the legacy `Float` convention; this is a brand-new table so there is no back-compat concern):
```prisma
model ReportSignature {
  id                String    @id @default(uuid()) @db.VarChar(50)
  generatedReportId String    @unique @map("generated_report_id") @db.VarChar(50)
  templateId        String    @map("template_id") @db.VarChar(50)
  provider          String    @default("docuseal") @db.VarChar(30)
  submissionId      String    @unique @map("submission_id") @db.VarChar(100)
  submitterEmail    String    @map("submitter_email") @db.VarChar(200)
  submitterName     String    @map("submitter_name") @db.VarChar(200)
  signUrl           String    @map("sign_url") @db.Text
  status            String    @default("pending") @db.VarChar(20)
  signedFilePath    String?   @map("signed_file_path") @db.Text
  auditLogPath      String?   @map("audit_log_path") @db.Text
  signedHash        String?   @map("signed_hash") @db.VarChar(64)
  submissionLog     Json?     @map("submission_log")
  errorMessage      String?   @map("error_message") @db.Text
  createdBy         String    @map("created_by") @db.VarChar(50)
  createdAt         DateTime  @default(now()) @map("created_at") @db.Timestamp(0)
  updatedAt         DateTime  @updatedAt @map("updated_at") @db.Timestamp(0)
  completedAt       DateTime? @map("completed_at")

  generatedReport GeneratedReport @relation(fields: [generatedReportId], references: [id], onDelete: Cascade)

  @@index([templateId])
  @@index([status])
  @@index([createdBy])
  @@map("report_signature")
}
```

- [ ] **Step 4: Create the migration**

Run (this is purely additive — new table + new column with a default — so there is no data-loss risk):
```powershell
pnpm --filter @ga10/web prisma:migrate --name add_report_docuseal_signature
```
Expected: a new folder `apps/web/prisma/migrations/<ts>_add_report_docuseal_signature/migration.sql` containing `CREATE TABLE "report_signature"` and `ALTER TABLE "report_template_v2" ADD COLUMN "requires_docuseal_signature"`.

- [ ] **Step 5: Review the generated SQL**

Open the new `migration.sql`. Confirm: (a) `ALTER TABLE "report_template_v2" ADD COLUMN "requires_docuseal_signature" BOOLEAN NOT NULL DEFAULT false`; (b) `CREATE TABLE "report_signature"` with the unique indexes on `submission_id` and `generated_report_id`; (c) a foreign key to `generated_report(id)` with `ON DELETE CASCADE`. No `DROP TABLE` of any existing table.

- [ ] **Step 6: Regenerate the client + verify reset/seed still work**

Run:
```powershell
pnpm --filter @ga10/web prisma:generate
pnpm --filter @ga10/web db:reset; pnpm --filter @ga10/web db:seed
```
Expected: client regenerates; reset applies all migrations including the new one; seed completes without error.

- [ ] **Step 7: Commit**

```powershell
git add apps/web/prisma/schema.prisma apps/web/prisma/migrations
git commit -m "feat(reports): add ReportSignature model + requiresDocusealSignature flag"
```

---

## Task 2: Shared WebSocket event type

**Files:**
- Modify: `packages/shared/src/types/ws-events.ts`

- [ ] **Step 1: Add the payload interface**

In `packages/shared/src/types/ws-events.ts`, near the other report payloads (e.g. after `SubscriptionExecutedPayload`), add:
```typescript
// Channel: `user:<id>`, event: 'report:signature'
export interface ReportSignaturePayload {
  generatedReportId: string;
  status: 'pending' | 'signed' | 'failed' | 'declined' | 'expired';
  signUrl?: string;
  error?: string;
}
```

- [ ] **Step 2: Register the event on `ServerToClientEvents`**

In the `ServerToClientEvents` interface, add:
```typescript
  'report:signature': (e: ReportSignaturePayload) => void;
```

- [ ] **Step 3: Typecheck shared consumers**

Run:
```powershell
pnpm --filter @ga10/web typecheck; pnpm --filter @ga10/worker typecheck
```
Expected: PASS.

- [ ] **Step 4: Commit**

```powershell
git add packages/shared/src/types/ws-events.ts
git commit -m "feat(reports): add report:signature WS event type"
```

---

## Task 3: Engine selector forces backend on the DocuSeal flag

**Files:**
- Modify: `apps/web/src/server/reports/engine/engine-selector.ts`
- Test: `apps/web/src/server/reports/engine/engine-selector.test.ts`

- [ ] **Step 1: Write the failing test**

Create `apps/web/src/server/reports/engine/engine-selector.test.ts`:
```typescript
import { describe, it, expect } from 'vitest';
import { selectEngine } from './engine-selector';

describe('selectEngine — DocuSeal', () => {
  it('forces backend when requiresDocusealSignature is true', () => {
    expect(selectEngine({ requiresDocusealSignature: true })).toBe('backend');
  });

  it('stays frontend for a simple report without the flag', () => {
    expect(selectEngine({ requiresDocusealSignature: false })).toBe('frontend');
  });

  it('still honors an explicit requestedEngine override', () => {
    expect(selectEngine({ requiresDocusealSignature: true, requestedEngine: 'frontend' })).toBe('frontend');
  });
});
```

- [ ] **Step 2: Run it to confirm failure**

Run:
```powershell
pnpm --filter @ga10/web test src/server/reports/engine/engine-selector.test.ts
```
Expected: FAIL — `requiresDocusealSignature` is not a known property / first assertion returns `'frontend'`.

- [ ] **Step 3: Implement**

In `engine-selector.ts`, add the field to `ComplexityFactors`:
```typescript
  requiresSignature?: boolean;
  requiresDocusealSignature?: boolean;
  requestedEngine?: ReportEngine;
```
And add it to the backend condition:
```typescript
  if (
    factors.requiresSignature ||
    factors.requiresDocusealSignature ||
    (factors.pageCount ?? 0) > 5 ||
    (factors.dataRowCount ?? 0) > 500 ||
    factors.hasSubreports ||
    factors.hasComplexCharts
  ) {
    return 'backend';
  }
```

- [ ] **Step 4: Run the test to confirm it passes**

Run:
```powershell
pnpm --filter @ga10/web test src/server/reports/engine/engine-selector.test.ts
```
Expected: PASS (3 tests).

- [ ] **Step 5: Commit**

```powershell
git add apps/web/src/server/reports/engine/engine-selector.ts apps/web/src/server/reports/engine/engine-selector.test.ts
git commit -m "feat(reports): force backend engine when DocuSeal signature required"
```

---

## Task 4: Generate route passes the flag to `selectEngine`

**Files:**
- Modify: `apps/web/src/app/api/reports/generate/route.ts`

- [ ] **Step 1: Read the existing flag-extraction + selectEngine call**

Open `apps/web/src/app/api/reports/generate/route.ts`. Locate the line:
```typescript
const requiresSignature = Boolean((template as Record<string, unknown>)['requiresSignature']);
```
and the `selectEngine({ ... })` call below it.

- [ ] **Step 2: Extract the new flag**

Immediately after the `requiresSignature` line, add:
```typescript
const requiresDocusealSignature = Boolean((template as Record<string, unknown>)['requiresDocusealSignature']);
```

- [ ] **Step 3: Pass it into `selectEngine`**

Add `requiresDocusealSignature` to the `selectEngine({ ... })` argument object:
```typescript
const selectedEngine = selectEngine({
  requestedEngine,
  requiresSignature,
  requiresDocusealSignature,
  hasSubreports,
  hasComplexCharts,
  pageCount,
  dataRowCount,
});
```

- [ ] **Step 4: Confirm the template fetch includes the column**

In the same file, find where `template` is loaded (`prisma.reportTemplate.findUnique`/`findFirst`). If it uses a `select`, add `requiresDocusealSignature: true` to it. If it has no `select` (returns all scalar fields), no change is needed — verify which it is and act accordingly.

- [ ] **Step 5: Typecheck**

Run:
```powershell
pnpm --filter @ga10/web typecheck
```
Expected: PASS.

- [ ] **Step 6: Commit**

```powershell
git add apps/web/src/app/api/reports/generate/route.ts
git commit -m "feat(reports): route the DocuSeal flag into engine selection"
```

---

## Task 5: Worker DocuSeal client + submission orchestration

**Files:**
- Create: `apps/worker/src/jobs/docuseal/client.ts`
- Create: `apps/worker/src/jobs/docuseal/submit.ts`
- Test: `apps/worker/src/jobs/docuseal/submit.test.ts`

- [ ] **Step 1: Write the client wrapper**

Create `apps/worker/src/jobs/docuseal/client.ts`:
```typescript
import docuseal from '@docuseal/api';
import { env } from '../../env';

let configured = false;
function ensureConfigured(): void {
  if (configured) return;
  docuseal.configure({ key: env.DOCUSEAL_API_KEY ?? '', url: env.DOCUSEAL_URL });
  configured = true;
}

export interface CreateSubmissionInput {
  name: string;
  pdfBase64: string;
  submitterEmail: string;
  submitterName: string;
  completedRedirectUrl: string;
}

export interface CreateSubmissionResult {
  submissionId: string;
  signUrl: string;
}

// DocuSeal's SDK is loosely typed; narrow the only fields we consume.
interface DocusealSubmissionResponse {
  id?: number | string;
  submitters?: Array<{ embed_src?: string }>;
}

export async function createSubmissionFromPdf(
  input: CreateSubmissionInput,
): Promise<CreateSubmissionResult> {
  ensureConfigured();
  const submission = (await docuseal.createSubmissionFromPdf({
    name: input.name,
    send_email: false,
    documents: [{ name: input.name, file: input.pdfBase64 }],
    submitters: [{ email: input.submitterEmail, name: input.submitterName }],
    completed_redirect_url: input.completedRedirectUrl,
  })) as DocusealSubmissionResponse;

  const submissionId = submission?.id != null ? String(submission.id) : '';
  const signUrl = submission?.submitters?.[0]?.embed_src ?? '';
  if (!submissionId || !signUrl) {
    throw new Error('docuseal: response missing submission id or submitters[0].embed_src');
  }
  return { submissionId, signUrl };
}
```

- [ ] **Step 2: Write the failing orchestration test**

Create `apps/worker/src/jobs/docuseal/submit.test.ts`:
```typescript
import { describe, it, expect, vi, beforeEach } from 'vitest';

const createSubmissionFromPdf = vi.hoisted(() => vi.fn());
const prisma = vi.hoisted(() => ({
  user: { findUnique: vi.fn() },
  reportSignature: { create: vi.fn(), upsert: vi.fn() },
}));
const hubEmit = vi.hoisted(() => vi.fn());

vi.mock('./client', () => ({ createSubmissionFromPdf }));
vi.mock('../../prisma', () => ({ prisma }));
vi.mock('../../ws/hub', () => ({ hub: { emit: hubEmit } }));
vi.mock('../../logger', () => ({ logger: { info: vi.fn(), error: vi.fn(), warn: vi.fn() } }));
vi.mock('../../env', () => ({ env: { NEXT_PUBLIC_APP_URL: 'https://app.test' } }));

import { createSignatureForReport } from './submit';

beforeEach(() => {
  vi.clearAllMocks();
  prisma.user.findUnique.mockResolvedValue({ email: 'u@test.com', firstName: 'Ana', lastName: 'Paz' });
});

const base = { generatedReportId: 'gr1', templateId: 't1', userId: 'u1', pdfBuffer: Buffer.from('PDF'), reportName: 'R' };

describe('createSignatureForReport', () => {
  it('creates a pending signature and emits a pending WS event on success', async () => {
    createSubmissionFromPdf.mockResolvedValue({ submissionId: '123', signUrl: 'https://sign' });
    await createSignatureForReport(base);

    expect(createSubmissionFromPdf).toHaveBeenCalledWith(
      expect.objectContaining({
        submitterEmail: 'u@test.com',
        submitterName: 'Ana Paz',
        completedRedirectUrl: 'https://app.test/reports/signature-completed',
      }),
    );
    expect(prisma.reportSignature.create).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ submissionId: '123', status: 'pending' }) }),
    );
    expect(hubEmit).toHaveBeenCalledWith('user:u1', 'report:signature', { generatedReportId: 'gr1', status: 'pending', signUrl: 'https://sign' });
  });

  it('records failed + emits failed WS event when DocuSeal throws, never re-throwing', async () => {
    createSubmissionFromPdf.mockRejectedValue(new Error('docuseal down'));
    await expect(createSignatureForReport(base)).resolves.toBeUndefined();
    expect(prisma.reportSignature.upsert).toHaveBeenCalledWith(
      expect.objectContaining({ where: { generatedReportId: 'gr1' } }),
    );
    expect(hubEmit).toHaveBeenCalledWith('user:u1', 'report:signature', { generatedReportId: 'gr1', status: 'failed', error: 'docuseal down' });
  });
});
```

- [ ] **Step 3: Run it to confirm failure**

Run:
```powershell
pnpm --filter @ga10/worker test src/jobs/docuseal/submit.test.ts
```
Expected: FAIL — `./submit` does not exist.

- [ ] **Step 4: Implement the orchestration**

Create `apps/worker/src/jobs/docuseal/submit.ts`:
```typescript
import { prisma } from '../../prisma';
import { logger } from '../../logger';
import { hub } from '../../ws/hub';
import { env } from '../../env';
import { createSubmissionFromPdf } from './client';

export interface CreateSignatureInput {
  generatedReportId: string;
  templateId: string;
  userId: string;
  pdfBuffer: Buffer;
  reportName: string;
}

// Creates a DocuSeal submission for a freshly rendered report PDF. Fully
// self-contained: any failure marks the signature `failed` and emits a failed
// WS event, but NEVER throws — the report PDF is already persisted and must
// stay `done`.
export async function createSignatureForReport(input: CreateSignatureInput): Promise<void> {
  const channel = `user:${input.userId}`;
  try {
    const signer = await prisma.user.findUnique({
      where: { id: input.userId },
      select: { email: true, firstName: true, lastName: true },
    });
    const submitterEmail = signer?.email ?? '';
    const submitterName =
      [signer?.firstName, signer?.lastName].filter(Boolean).join(' ') || submitterEmail || input.userId;
    if (!submitterEmail) throw new Error(`No email on file for user ${input.userId}`);

    const baseUrl = (env.NEXT_PUBLIC_APP_URL ?? 'http://localhost:3650').replace(/\/$/, '');
    const completedRedirectUrl = `${baseUrl}/reports/signature-completed`;

    const { submissionId, signUrl } = await createSubmissionFromPdf({
      name: input.reportName,
      pdfBase64: input.pdfBuffer.toString('base64'),
      submitterEmail,
      submitterName,
      completedRedirectUrl,
    });

    await prisma.reportSignature.create({
      data: {
        generatedReportId: input.generatedReportId,
        templateId: input.templateId,
        submissionId,
        submitterEmail,
        submitterName,
        signUrl,
        status: 'pending',
        createdBy: input.userId,
      },
    });

    hub.emit(channel, 'report:signature', {
      generatedReportId: input.generatedReportId,
      status: 'pending',
      signUrl,
    });
    logger.info({ generatedReportId: input.generatedReportId, submissionId }, 'docuseal: submission created');
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Unknown error';
    logger.error({ err, generatedReportId: input.generatedReportId }, 'docuseal: submission failed');
    // Synthetic submissionId keeps the unique constraint satisfied for the failed row.
    await prisma.reportSignature
      .upsert({
        where: { generatedReportId: input.generatedReportId },
        create: {
          generatedReportId: input.generatedReportId,
          templateId: input.templateId,
          submissionId: `failed-${input.generatedReportId}`,
          submitterEmail: '',
          submitterName: '',
          signUrl: '',
          status: 'failed',
          errorMessage: message,
          createdBy: input.userId,
        },
        update: { status: 'failed', errorMessage: message },
      })
      .catch(() => undefined);
    hub.emit(channel, 'report:signature', {
      generatedReportId: input.generatedReportId,
      status: 'failed',
      error: message,
    });
  }
}
```

- [ ] **Step 5: Run the test to confirm it passes**

Run:
```powershell
pnpm --filter @ga10/worker test src/jobs/docuseal/submit.test.ts
```
Expected: PASS (2 tests).

- [ ] **Step 6: Commit**

```powershell
git add apps/worker/src/jobs/docuseal
git commit -m "feat(reports): worker DocuSeal client + submission orchestration"
```

---

## Task 6: Wire DocuSeal into the report-generate job

**Files:**
- Modify: `apps/worker/src/jobs/report-generate.job.ts`

- [ ] **Step 1: Import the orchestration**

At the top of `apps/worker/src/jobs/report-generate.job.ts`, with the other local imports, add:
```typescript
import { createSignatureForReport } from './docuseal/submit';
```

- [ ] **Step 2: Add the DocuSeal step after the report is marked `done`**

Find the `await prisma.generatedReport.update({ ... status: 'done' ... })` block. **Immediately after it** (and before the `hub.emit(channel, 'job:done', …)` line), insert:
```typescript
    // External DocuSeal signature (PDF only). Self-contained + non-throwing:
    // a failure here marks the signature `failed` but never affects the
    // already-persisted, `done` report.
    if (template.requiresDocusealSignature && extension === 'pdf') {
      await createSignatureForReport({
        generatedReportId,
        templateId,
        userId,
        pdfBuffer: fileBuffer,
        reportName: template.name,
      });
    }
```

- [ ] **Step 3: Typecheck the worker**

Run:
```powershell
pnpm --filter @ga10/worker typecheck
```
Expected: PASS. (`template.requiresDocusealSignature` is now a known column after `prisma:generate` in Task 1.)

- [ ] **Step 4: Commit**

```powershell
git add apps/worker/src/jobs/report-generate.job.ts
git commit -m "feat(reports): trigger DocuSeal submission after PDF render"
```

---

## Task 7: Webhook HMAC verification

**Files:**
- Create: `apps/web/src/server/reports/docuseal/webhook-verify.ts`
- Test: `apps/web/src/server/reports/docuseal/webhook-verify.test.ts`

- [ ] **Step 1: Write the failing test**

Create `apps/web/src/server/reports/docuseal/webhook-verify.test.ts`:
```typescript
import { describe, it, expect } from 'vitest';
import { createHmac } from 'node:crypto';
import { verifyDocusealSignature } from './webhook-verify';

const SECRET = 'topsecret';
const BODY = JSON.stringify({ event_type: 'submission.completed', data: { id: 1 } });
const sig = createHmac('sha256', SECRET).update(BODY, 'utf8').digest('hex');

describe('verifyDocusealSignature', () => {
  it('accepts a correct hex signature', () => {
    expect(verifyDocusealSignature(BODY, sig, SECRET)).toBe(true);
  });
  it('accepts a "sha256=" prefixed signature', () => {
    expect(verifyDocusealSignature(BODY, `sha256=${sig}`, SECRET)).toBe(true);
  });
  it('rejects a wrong signature', () => {
    expect(verifyDocusealSignature(BODY, 'deadbeef', SECRET)).toBe(false);
  });
  it('rejects when header or secret is missing', () => {
    expect(verifyDocusealSignature(BODY, null, SECRET)).toBe(false);
    expect(verifyDocusealSignature(BODY, sig, '')).toBe(false);
  });
  it('rejects when the body is tampered', () => {
    expect(verifyDocusealSignature(BODY + 'x', sig, SECRET)).toBe(false);
  });
});
```

- [ ] **Step 2: Run it to confirm failure**

Run:
```powershell
pnpm --filter @ga10/web test src/server/reports/docuseal/webhook-verify.test.ts
```
Expected: FAIL — module not found.

- [ ] **Step 3: Implement**

Create `apps/web/src/server/reports/docuseal/webhook-verify.ts`:
```typescript
import { createHmac, timingSafeEqual } from 'node:crypto';

// HMAC-SHA256 of the raw request body, compared (timing-safe) against the
// signature header. DocuSeal sends this when a webhook secret is configured;
// the header is accepted both raw-hex and "sha256=<hex>" form.
//
// NOTE: confirm DocuSeal's exact header name/algorithm against their docs
// during integration. Default header consumed by the route: x-docuseal-signature.
export function verifyDocusealSignature(
  rawBody: string,
  signatureHeader: string | null,
  secret: string,
): boolean {
  if (!signatureHeader || !secret) return false;
  const provided = signatureHeader.startsWith('sha256=') ? signatureHeader.slice(7) : signatureHeader;
  const expected = createHmac('sha256', secret).update(rawBody, 'utf8').digest('hex');
  const a = Buffer.from(expected, 'utf8');
  const b = Buffer.from(provided, 'utf8');
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}
```

- [ ] **Step 4: Run the test to confirm it passes**

Run:
```powershell
pnpm --filter @ga10/web test src/server/reports/docuseal/webhook-verify.test.ts
```
Expected: PASS (5 assertions across the cases).

- [ ] **Step 5: Commit**

```powershell
git add apps/web/src/server/reports/docuseal/webhook-verify.ts apps/web/src/server/reports/docuseal/webhook-verify.test.ts
git commit -m "feat(reports): DocuSeal webhook HMAC verification"
```

---

## Task 8: Webhook payload types (zod)

**Files:**
- Create: `apps/web/src/server/reports/docuseal/types.ts`

- [ ] **Step 1: Create the schema + types**

Create `apps/web/src/server/reports/docuseal/types.ts`:
```typescript
import { z } from 'zod';

// Minimal, tolerant schema for the inbound DocuSeal webhook. We only validate
// the fields we consume; unknown fields are allowed (DocuSeal may add more).
export const docusealWebhookSchema = z.object({
  event_type: z.string(),
  data: z.object({
    id: z.union([z.string(), z.number()]),
    documents: z
      .array(z.object({ name: z.string().optional(), url: z.string().url() }))
      .optional(),
    audit_log_url: z.string().url().optional(),
  }),
});

export type DocusealWebhookPayload = z.infer<typeof docusealWebhookSchema>;

// Maps a DocuSeal event_type onto our ReportSignature.status terminal values.
export function mapEventToStatus(
  eventType: string,
): 'signed' | 'declined' | 'expired' | null {
  switch (eventType) {
    case 'submission.completed':
    case 'form.completed':
      return 'signed';
    case 'submission.declined':
    case 'form.declined':
      return 'declined';
    case 'submission.expired':
      return 'expired';
    default:
      return null;
  }
}
```

- [ ] **Step 2: Typecheck**

Run:
```powershell
pnpm --filter @ga10/web typecheck
```
Expected: PASS.

- [ ] **Step 3: Commit**

```powershell
git add apps/web/src/server/reports/docuseal/types.ts
git commit -m "feat(reports): DocuSeal webhook payload schema + status mapping"
```

---

## Task 9: DocuSeal service (`handleWebhook` + `getSignatureStatus`)

**Files:**
- Create: `apps/web/src/server/reports/docuseal/service.ts`
- Test: `apps/web/src/server/reports/docuseal/service.test.ts`

> **Pre-step — verify the web Redis import.** Open `apps/web/src/server/services/theme.service.ts` and copy the exact import it uses for `redis` (the agent reported `await redis.publish(...)` there). Use that same import specifier in `service.ts` below (the plan assumes `import { redis } from '@/server/redis';` — adjust if theme.service differs).

- [ ] **Step 1: Write the failing test**

Create `apps/web/src/server/reports/docuseal/service.test.ts`:
```typescript
import { describe, it, expect, vi, beforeEach } from 'vitest';

const prisma = vi.hoisted(() => ({
  reportSignature: { findUnique: vi.fn(), update: vi.fn() },
}));
const storagePut = vi.hoisted(() => vi.fn());
const storagePresign = vi.hoisted(() => vi.fn());
const redisPublish = vi.hoisted(() => vi.fn());

vi.mock('@/server/prisma', () => ({ prisma }));
vi.mock('@/server/storage/storage', () => ({ storage: { put: storagePut, presign: storagePresign } }));
vi.mock('@/server/redis', () => ({ redis: { publish: redisPublish } }));

import { handleWebhook, getSignatureStatus } from './service';

beforeEach(() => {
  vi.clearAllMocks();
  // Global fetch returns a fake signed PDF / audit log.
  vi.stubGlobal('fetch', vi.fn(async () => ({
    ok: true,
    headers: { get: () => 'application/pdf' },
    arrayBuffer: async () => new Uint8Array([1, 2, 3]).buffer,
  })));
});

const row = {
  id: 's1', generatedReportId: 'gr1', createdBy: 'u1', submissionId: '123', status: 'pending',
  signUrl: 'https://sign', signedFilePath: null, auditLogPath: null,
};

describe('handleWebhook', () => {
  it('downloads, stores, marks signed, and publishes to redis', async () => {
    prisma.reportSignature.findUnique.mockResolvedValue(row);
    await handleWebhook({
      event_type: 'submission.completed',
      data: { id: '123', documents: [{ url: 'https://d/signed.pdf' }], audit_log_url: 'https://d/audit.pdf' },
    });
    expect(storagePut).toHaveBeenCalledWith('reports/gr1.signed.pdf', expect.anything(), 'application/pdf');
    expect(storagePut).toHaveBeenCalledWith('reports/gr1.audit.pdf', expect.anything(), 'application/pdf');
    expect(prisma.reportSignature.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: 'signed' }) }),
    );
    expect(redisPublish).toHaveBeenCalledWith('report:signature:u1', expect.stringContaining('"status":"signed"'));
  });

  it('is idempotent: a webhook for an already-signed row is a no-op', async () => {
    prisma.reportSignature.findUnique.mockResolvedValue({ ...row, status: 'signed' });
    await handleWebhook({ event_type: 'submission.completed', data: { id: '123', documents: [{ url: 'https://d/s.pdf' }] } });
    expect(storagePut).not.toHaveBeenCalled();
    expect(prisma.reportSignature.update).not.toHaveBeenCalled();
  });

  it('marks declined without downloading', async () => {
    prisma.reportSignature.findUnique.mockResolvedValue(row);
    await handleWebhook({ event_type: 'submission.declined', data: { id: '123' } });
    expect(storagePut).not.toHaveBeenCalled();
    expect(prisma.reportSignature.update).toHaveBeenCalledWith(
      expect.objectContaining({ data: expect.objectContaining({ status: 'declined' }) }),
    );
    expect(redisPublish).toHaveBeenCalledWith('report:signature:u1', expect.stringContaining('"status":"declined"'));
  });

  it('ignores an unknown submissionId', async () => {
    prisma.reportSignature.findUnique.mockResolvedValue(null);
    await handleWebhook({ event_type: 'submission.completed', data: { id: 'nope', documents: [{ url: 'https://d/s.pdf' }] } });
    expect(prisma.reportSignature.update).not.toHaveBeenCalled();
  });
});

describe('getSignatureStatus', () => {
  it('returns null when no signature exists', async () => {
    prisma.reportSignature.findUnique.mockResolvedValue(null);
    expect(await getSignatureStatus('grX')).toBeNull();
  });

  it('returns presigned download URLs when signed', async () => {
    prisma.reportSignature.findUnique.mockResolvedValue({
      ...row, status: 'signed', signedFilePath: 'reports/gr1.signed.pdf', auditLogPath: 'reports/gr1.audit.pdf',
    });
    storagePresign.mockResolvedValueOnce('https://dl/signed').mockResolvedValueOnce('https://dl/audit');
    const res = await getSignatureStatus('gr1');
    expect(res).toEqual({
      status: 'signed', signUrl: 'https://sign',
      signedDownloadUrl: 'https://dl/signed', auditDownloadUrl: 'https://dl/audit',
    });
  });
});
```

- [ ] **Step 2: Run it to confirm failure**

Run:
```powershell
pnpm --filter @ga10/web test src/server/reports/docuseal/service.test.ts
```
Expected: FAIL — module not found.

- [ ] **Step 3: Implement the service**

Create `apps/web/src/server/reports/docuseal/service.ts` (adjust the `redis` import per the Pre-step):
```typescript
import { createHash } from 'node:crypto';
import { prisma } from '@/server/prisma';
import { storage } from '@/server/storage/storage';
import { redis } from '@/server/redis';
import { docusealWebhookSchema, mapEventToStatus, type DocusealWebhookPayload } from './types';

const PRESIGN_TTL_SEC = 300;
const TERMINAL = new Set(['signed', 'declined', 'expired', 'failed']);

export interface SignatureStatusDto {
  status: string;
  signUrl: string;
  signedDownloadUrl?: string;
  auditDownloadUrl?: string;
}

async function downloadPdf(url: string): Promise<Buffer> {
  const res = await fetch(url);
  if (!res.ok) throw new Error(`docuseal: download failed ${res.status} for ${url}`);
  const ct = res.headers.get('content-type') ?? '';
  if (!ct.includes('application/pdf') && !ct.includes('octet-stream')) {
    throw new Error(`docuseal: unexpected content-type "${ct}" for ${url}`);
  }
  return Buffer.from(await res.arrayBuffer());
}

async function publish(userId: string, generatedReportId: string, status: string): Promise<void> {
  await redis
    .publish(`report:signature:${userId}`, JSON.stringify({ generatedReportId, status }))
    .catch(() => undefined);
}

// Processes a DocuSeal webhook. Idempotent by submissionId: a webhook for a
// row already in a terminal state is a no-op. Accepts the raw parsed JSON;
// validates with zod and ignores events / submissions we don't track.
export async function handleWebhook(payload: unknown): Promise<void> {
  const parsed: DocusealWebhookPayload = docusealWebhookSchema.parse(payload);
  const status = mapEventToStatus(parsed.event_type);
  if (!status) return; // event we don't act on

  const submissionId = String(parsed.data.id);
  const sig = await prisma.reportSignature.findUnique({ where: { submissionId } });
  if (!sig) return; // unknown submission
  if (TERMINAL.has(sig.status)) return; // idempotent

  if (status === 'signed') {
    const signedUrl = parsed.data.documents?.[0]?.url;
    if (!signedUrl) throw new Error('docuseal: completed event without a signed document url');
    const signedPdf = await downloadPdf(signedUrl);
    const signedKey = `reports/${sig.generatedReportId}.signed.pdf`;
    await storage.put(signedKey, signedPdf, 'application/pdf');

    let auditKey: string | null = null;
    if (parsed.data.audit_log_url) {
      const auditPdf = await downloadPdf(parsed.data.audit_log_url);
      auditKey = `reports/${sig.generatedReportId}.audit.pdf`;
      await storage.put(auditKey, auditPdf, 'application/pdf');
    }

    await prisma.reportSignature.update({
      where: { submissionId },
      data: {
        status: 'signed',
        signedFilePath: signedKey,
        auditLogPath: auditKey,
        signedHash: createHash('sha256').update(signedPdf).digest('hex'),
        submissionLog: parsed as unknown as object,
        completedAt: new Date(),
      },
    });
  } else {
    await prisma.reportSignature.update({
      where: { submissionId },
      data: { status, submissionLog: parsed as unknown as object, completedAt: new Date() },
    });
  }

  await publish(sig.createdBy, sig.generatedReportId, status);
}

// Returns the signature status (+ presigned download URLs when available) for a
// report, or null if no signature was ever created. Used by the modal's initial
// load and its polling fallback.
export async function getSignatureStatus(
  generatedReportId: string,
): Promise<SignatureStatusDto | null> {
  const sig = await prisma.reportSignature.findUnique({ where: { generatedReportId } });
  if (!sig) return null;
  const dto: SignatureStatusDto = { status: sig.status, signUrl: sig.signUrl };
  if (sig.signedFilePath) dto.signedDownloadUrl = await storage.presign(sig.signedFilePath, 'get', PRESIGN_TTL_SEC);
  if (sig.auditLogPath) dto.auditDownloadUrl = await storage.presign(sig.auditLogPath, 'get', PRESIGN_TTL_SEC);
  return dto;
}
```

- [ ] **Step 4: Run the test to confirm it passes**

Run:
```powershell
pnpm --filter @ga10/web test src/server/reports/docuseal/service.test.ts
```
Expected: PASS (6 tests).

- [ ] **Step 5: Commit**

```powershell
git add apps/web/src/server/reports/docuseal/service.ts apps/web/src/server/reports/docuseal/service.test.ts
git commit -m "feat(reports): DocuSeal webhook handler + signature status service"
```

---

## Task 10: Webhook route (`POST /api/reports/docuseal/webhook`)

**Files:**
- Create: `apps/web/src/app/api/reports/docuseal/webhook/route.ts`
- Test: `apps/web/src/app/api/reports/docuseal/webhook/route.test.ts`

- [ ] **Step 1: Write the failing test**

Create `apps/web/src/app/api/reports/docuseal/webhook/route.test.ts`:
```typescript
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { createHmac } from 'node:crypto';

const handleWebhook = vi.hoisted(() => vi.fn());
vi.mock('@/server/reports/docuseal/service', () => ({ handleWebhook }));
vi.mock('@/server/env', () => ({ env: { DOCUSEAL_WEBHOOK_SECRET: 'sek' } }));

import { POST } from './route';

const sign = (body: string) => createHmac('sha256', 'sek').update(body, 'utf8').digest('hex');
const req = (body: string, sig: string | null) =>
  new Request('http://x/api/reports/docuseal/webhook', {
    method: 'POST',
    headers: sig ? { 'x-docuseal-signature': sig } : {},
    body,
  });

beforeEach(() => vi.clearAllMocks());

describe('POST /api/reports/docuseal/webhook', () => {
  it('401s on a missing/invalid signature without calling the service', async () => {
    const body = JSON.stringify({ event_type: 'submission.completed', data: { id: 1 } });
    const res = await POST(req(body, 'bad'));
    expect(res.status).toBe(401);
    expect(handleWebhook).not.toHaveBeenCalled();
  });

  it('200s and delegates to the service on a valid signature', async () => {
    const body = JSON.stringify({ event_type: 'submission.completed', data: { id: 1 } });
    const res = await POST(req(body, sign(body)));
    expect(res.status).toBe(200);
    expect(handleWebhook).toHaveBeenCalledWith(JSON.parse(body));
  });

  it('400s on a malformed JSON body (after passing HMAC)', async () => {
    const body = '{not json';
    const res = await POST(req(body, sign(body)));
    expect(res.status).toBe(400);
    expect(handleWebhook).not.toHaveBeenCalled();
  });
});
```

- [ ] **Step 2: Run it to confirm failure**

Run:
```powershell
pnpm --filter @ga10/web test src/app/api/reports/docuseal/webhook/route.test.ts
```
Expected: FAIL — module not found.

- [ ] **Step 3: Implement the route**

Create `apps/web/src/app/api/reports/docuseal/webhook/route.ts`:
```typescript
import { type NextRequest, NextResponse } from 'next/server';
import { env } from '@/server/env';
import { verifyDocusealSignature } from '@/server/reports/docuseal/webhook-verify';
import { handleWebhook } from '@/server/reports/docuseal/service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest | Request): Promise<NextResponse> {
  const raw = await req.text();
  const signature = req.headers.get('x-docuseal-signature');
  if (!verifyDocusealSignature(raw, signature, env.DOCUSEAL_WEBHOOK_SECRET ?? '')) {
    return NextResponse.json({ error: 'invalid_signature' }, { status: 401 });
  }

  let payload: unknown;
  try {
    payload = JSON.parse(raw);
  } catch {
    return NextResponse.json({ error: 'invalid_json' }, { status: 400 });
  }

  try {
    await handleWebhook(payload);
    return NextResponse.json({ ok: true });
  } catch {
    // Swallow + 200 so DocuSeal does not hammer retries on a transient error;
    // the row stays non-terminal and a later retry/poll reconciles it.
    return NextResponse.json({ ok: true });
  }
}
```

- [ ] **Step 4: Run the test to confirm it passes**

Run:
```powershell
pnpm --filter @ga10/web test src/app/api/reports/docuseal/webhook/route.test.ts
```
Expected: PASS (3 tests).

- [ ] **Step 5: Commit**

```powershell
git add apps/web/src/app/api/reports/docuseal/webhook
git commit -m "feat(reports): DocuSeal webhook route (HMAC-gated)"
```

---

## Task 11: Signature status route (`GET /api/reports/signature/[generatedReportId]`)

**Files:**
- Create: `apps/web/src/app/api/reports/signature/[generatedReportId]/route.ts`
- Test: `apps/web/src/app/api/reports/signature/[generatedReportId]/route.test.ts`

> **Pattern source:** `apps/web/src/app/api/reports/download/[jobId]/route.ts` — uses `withAuth`, `json`, ownership check (`requestedBy === claims.sub` or admin).

- [ ] **Step 1: Write the failing test**

Create `apps/web/src/app/api/reports/signature/[generatedReportId]/route.test.ts`:
```typescript
import { describe, it, expect, vi, beforeEach } from 'vitest';

const prisma = vi.hoisted(() => ({ generatedReport: { findUnique: vi.fn() } }));
const getSignatureStatus = vi.hoisted(() => vi.fn());

// withAuth passes through a synthetic claims object for the test.
vi.mock('@/server/http/with-auth', () => ({
  withAuth: (h: (a: { params: Promise<{ generatedReportId: string }>; claims: { sub: string; roles: string[] } }) => unknown) =>
    (_req: unknown, ctx: { params: Promise<{ generatedReportId: string }> }) =>
      h({ params: ctx.params, claims: { sub: 'u1', roles: [] } }),
}));
vi.mock('@/server/prisma', () => ({ prisma }));
vi.mock('@/server/reports/docuseal/service', () => ({ getSignatureStatus }));

import { GET } from './route';

const call = (id: string) => GET(new Request('http://x'), { params: Promise.resolve({ generatedReportId: id }) });

beforeEach(() => vi.clearAllMocks());

describe('GET /api/reports/signature/[generatedReportId]', () => {
  it('404s when the report does not exist', async () => {
    prisma.generatedReport.findUnique.mockResolvedValue(null);
    const res = await call('grX');
    expect(res.status).toBe(404);
  });

  it('403s when the caller does not own the report', async () => {
    prisma.generatedReport.findUnique.mockResolvedValue({ id: 'gr1', requestedBy: 'someoneElse' });
    const res = await call('gr1');
    expect(res.status).toBe(403);
  });

  it('returns the signature status for the owner', async () => {
    prisma.generatedReport.findUnique.mockResolvedValue({ id: 'gr1', requestedBy: 'u1' });
    getSignatureStatus.mockResolvedValue({ status: 'pending', signUrl: 'https://sign' });
    const res = await call('gr1');
    const body = await res.json();
    expect(body).toEqual({ status: 'pending', signUrl: 'https://sign' });
  });

  it('returns {status:none} when no signature exists', async () => {
    prisma.generatedReport.findUnique.mockResolvedValue({ id: 'gr1', requestedBy: 'u1' });
    getSignatureStatus.mockResolvedValue(null);
    const res = await call('gr1');
    const body = await res.json();
    expect(body).toEqual({ status: 'none' });
  });
});
```

- [ ] **Step 2: Run it to confirm failure**

Run:
```powershell
pnpm --filter @ga10/web test "src/app/api/reports/signature/[generatedReportId]/route.test.ts"
```
Expected: FAIL — module not found.

- [ ] **Step 3: Implement the route**

Create `apps/web/src/app/api/reports/signature/[generatedReportId]/route.ts`:
```typescript
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { NotFoundError, ForbiddenError } from '@/server/http/errors';
import { prisma } from '@/server/prisma';
import { getSignatureStatus } from '@/server/reports/docuseal/service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth<{ generatedReportId: string }>(async ({ params, claims }) => {
  const { generatedReportId } = await params;

  const report = await prisma.generatedReport.findUnique({
    where: { id: generatedReportId },
    select: { id: true, requestedBy: true },
  });
  if (!report) throw new NotFoundError(`Report ${generatedReportId}`);

  const isAdmin = claims.roles.includes('admin');
  if (!isAdmin && report.requestedBy !== claims.sub) {
    throw new ForbiddenError('not_your_report');
  }

  const status = await getSignatureStatus(generatedReportId);
  return json(status ?? { status: 'none' });
}, { csrf: false });
```

- [ ] **Step 4: Run the test to confirm it passes**

Run:
```powershell
pnpm --filter @ga10/web test "src/app/api/reports/signature/[generatedReportId]/route.test.ts"
```
Expected: PASS (4 tests).

- [ ] **Step 5: Commit**

```powershell
git add "apps/web/src/app/api/reports/signature"
git commit -m "feat(reports): signature status endpoint (auth + presigned URLs)"
```

---

## Task 12: Worker Redis→hub signature broadcast

**Files:**
- Create: `apps/worker/src/channels/signature-broadcast.ts`
- Modify: `apps/worker/src/index.ts`

> **Pattern source:** `apps/worker/src/channels/theme-broadcast.ts` (psubscribe + `hub.emit`).

- [ ] **Step 1: Create the subscriber**

Create `apps/worker/src/channels/signature-broadcast.ts`:
```typescript
import { redis } from '../redis';
import { hub } from '../ws/hub';
import { logger } from '../logger';

// Bridges web-side signature webhook events to connected WS clients. The web
// app publishes `report:signature:{userId}` with a JSON ReportSignaturePayload;
// we forward it to the user's WS channel. Mirrors theme-broadcast.ts.
export function initSignatureBroadcast(): void {
  const sub = redis.duplicate();
  void sub.psubscribe('report:signature:*');
  sub.on('pmessage', (_pattern: string, channel: string, message: string) => {
    try {
      const userId = channel.slice('report:signature:'.length);
      const payload = JSON.parse(message) as unknown;
      hub.emit(`user:${userId}`, 'report:signature', payload);
    } catch (err) {
      logger.warn({ err, channel }, 'signature-broadcast: bad message');
    }
  });
  logger.info('signature-broadcast: subscribed to report:signature:*');
}
```

- [ ] **Step 2: Wire it into the worker bootstrap**

In `apps/worker/src/index.ts`, next to the existing `initThemeBroadcast()` import and call, add the import:
```typescript
import { initSignatureBroadcast } from './channels/signature-broadcast';
```
and the call (right after `initThemeBroadcast();`):
```typescript
  initSignatureBroadcast();
```

- [ ] **Step 3: Typecheck the worker**

Run:
```powershell
pnpm --filter @ga10/worker typecheck
```
Expected: PASS.

- [ ] **Step 4: Commit**

```powershell
git add apps/worker/src/channels/signature-broadcast.ts apps/worker/src/index.ts
git commit -m "feat(reports): forward DocuSeal webhook events to WS via Redis"
```

---

## Task 13: i18n keys

**Files:**
- Modify: `apps/web/messages/en.json`

- [ ] **Step 1: Add the `reports.docuseal` namespace to `en.json`**

In `apps/web/messages/en.json`, inside the `reports` object, add a `docuseal` group:
```json
    "docuseal": {
      "settingLabel": "Require digital signature (DocuSeal)",
      "settingHint": "When on, generating this report creates a DocuSeal signature request for the person who generated it.",
      "modalTitle": "Sign report",
      "instructions": "Review and sign the document below. You can also open it in a new tab.",
      "openInTab": "Open to sign",
      "statusPending": "Waiting for your signature…",
      "statusSigned": "Signed",
      "statusFailed": "Signature could not be started",
      "statusDeclined": "Signature was declined",
      "statusExpired": "Signature request expired",
      "downloadSigned": "Download signed PDF",
      "downloadAudit": "Download audit log",
      "retry": "Regenerate report",
      "close": "Close",
      "completedTitle": "Signature received",
      "completedBody": "Thanks — you can close this window and return to the app."
    }
```
(Place it adjacent to the existing `reports.viewer` / `reports.generate` groups; ensure valid JSON commas.)

- [ ] **Step 2: Propagate to all 7 languages**

Run:
```powershell
pnpm --filter @ga10/web i18n:sync
```
Expected: `es, fr, pt, ar, de, it` message files gain the `reports.docuseal.*` keys with `[TODO]` placeholders.

- [ ] **Step 3: Verify valid JSON**

Run:
```powershell
pnpm --filter @ga10/web lint
```
Expected: PASS (no JSON parse errors). If Biome doesn't cover JSON here, instead confirm the dev server / typecheck loads messages without error.

- [ ] **Step 4: Commit**

```powershell
git add apps/web/messages
git commit -m "feat(reports): i18n keys for DocuSeal signature (en + sync)"
```

---

## Task 14: `DocusealSignatureModal` component

**Files:**
- Create: `apps/web/src/components/reports/docuseal/DocusealSignatureModal.tsx`

> **Pattern source:** PrimeReact `Dialog` usage in `apps/web/src/components/reports/wizard/shared/CalcColumnDialog.tsx`; WS consumption pattern in `apps/web/src/hooks/useNotificationSocket.ts` (`ws.onmessage` → `JSON.parse` → check `msg.event`).

- [ ] **Step 1: Create the modal**

Create `apps/web/src/components/reports/docuseal/DocusealSignatureModal.tsx`:
```tsx
'use client';
import { useCallback, useEffect, useRef, useState } from 'react';
import { useTranslations } from 'next-intl';
import { Dialog } from 'primereact/dialog';
import { Button } from 'primereact/button';
import type { ReportSignaturePayload } from '@ga10/shared';

interface SignatureState {
  status: 'pending' | 'signed' | 'failed' | 'declined' | 'expired' | 'none';
  signUrl?: string;
  signedDownloadUrl?: string;
  auditDownloadUrl?: string;
  error?: string;
}

interface DocusealSignatureModalProps {
  generatedReportId: string;
  initialSignUrl?: string;
  visible: boolean;
  onHide: () => void;
  onRetry?: () => void;
}

const POLL_INTERVAL_MS = 5000;

export function DocusealSignatureModal({
  generatedReportId,
  initialSignUrl,
  visible,
  onHide,
  onRetry,
}: DocusealSignatureModalProps) {
  const t = useTranslations('reports.docuseal');
  const [state, setState] = useState<SignatureState>({ status: 'pending', signUrl: initialSignUrl });
  const wsRef = useRef<WebSocket | null>(null);

  // Initial load + polling fallback against the status endpoint.
  const refresh = useCallback(async () => {
    try {
      const res = await fetch(`/api/reports/signature/${generatedReportId}`);
      if (!res.ok) return;
      const data = (await res.json()) as SignatureState;
      setState((prev) => ({ ...prev, ...data }));
    } catch {
      // ignore — WS or the next poll will catch up
    }
  }, [generatedReportId]);

  useEffect(() => {
    if (!visible) return;
    void refresh();
    const id = setInterval(() => {
      // Stop polling once terminal.
      setState((prev) => {
        if (prev.status !== 'pending' && prev.status !== 'none') return prev;
        void refresh();
        return prev;
      });
    }, POLL_INTERVAL_MS);
    return () => clearInterval(id);
  }, [visible, refresh]);

  // WebSocket: live updates (best-effort; polling is the safety net).
  useEffect(() => {
    if (!visible) return;
    const proto = window.location.protocol === 'https:' ? 'wss' : 'ws';
    let ws: WebSocket;
    try {
      ws = new WebSocket(`${proto}://${window.location.host}/ws`);
    } catch {
      return;
    }
    wsRef.current = ws;
    ws.onmessage = (e) => {
      try {
        const msg = JSON.parse(e.data as string) as { event: string; payload: unknown };
        if (msg.event !== 'report:signature') return;
        const p = msg.payload as ReportSignaturePayload;
        if (p.generatedReportId !== generatedReportId) return;
        setState((prev) => ({ ...prev, status: p.status, signUrl: p.signUrl ?? prev.signUrl, error: p.error }));
        if (p.status === 'signed') void refresh(); // pull the presigned download URLs
      } catch {
        // ignore malformed frames
      }
    };
    return () => {
      ws.close();
      wsRef.current = null;
    };
  }, [visible, generatedReportId, refresh]);

  const isPending = state.status === 'pending' || state.status === 'none';
  const isError = state.status === 'failed' || state.status === 'declined' || state.status === 'expired';

  const footer = (
    <div style={{ display: 'flex', justifyContent: 'flex-end', gap: 8 }}>
      {state.status === 'signed' && state.signedDownloadUrl && (
        <Button label={t('downloadSigned')} icon="pi pi-download" onClick={() => window.open(state.signedDownloadUrl, '_blank')} />
      )}
      {state.status === 'signed' && state.auditDownloadUrl && (
        <Button label={t('downloadAudit')} icon="pi pi-file" text onClick={() => window.open(state.auditDownloadUrl, '_blank')} />
      )}
      {isError && onRetry && <Button label={t('retry')} icon="pi pi-refresh" onClick={onRetry} />}
      <Button label={t('close')} text onClick={onHide} />
    </div>
  );

  return (
    <Dialog
      header={t('modalTitle')}
      visible={visible}
      onHide={onHide}
      style={{ width: 720, maxWidth: '96vw' }}
      modal
      draggable={false}
      footer={footer}
    >
      {isPending && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 12 }}>
          <p style={{ margin: 0, color: '#475569', fontSize: 13 }}>{t('instructions')}</p>
          {state.signUrl ? (
            <>
              <iframe src={state.signUrl} title={t('modalTitle')} style={{ width: '100%', height: 460, border: '1px solid #e2e8f0', borderRadius: 8 }} />
              <a href={state.signUrl} target="_blank" rel="noreferrer" style={{ fontSize: 13 }}>
                {t('openInTab')}
              </a>
            </>
          ) : (
            <p style={{ margin: 0 }}>{t('statusPending')}</p>
          )}
        </div>
      )}
      {state.status === 'signed' && (
        <p style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#16a34a', fontSize: 14, margin: 0 }}>
          <i className="pi pi-check-circle" /> {t('statusSigned')}
        </p>
      )}
      {isError && (
        <p style={{ display: 'flex', alignItems: 'center', gap: 8, color: '#dc2626', fontSize: 14, margin: 0 }}>
          <i className="pi pi-exclamation-triangle" />
          {state.status === 'failed' && t('statusFailed')}
          {state.status === 'declined' && t('statusDeclined')}
          {state.status === 'expired' && t('statusExpired')}
        </p>
      )}
    </Dialog>
  );
}
```

> **Verify the WS URL.** This modal connects to `/ws`. Confirm the actual client WS path used elsewhere (check `apps/web/src/hooks/useNotificationSocket.ts` for how it builds the WebSocket URL — match its host/path/auth approach exactly; adjust the `new WebSocket(...)` line if it differs). The polling fallback guarantees correctness even if the WS connection never opens.

- [ ] **Step 2: Typecheck**

Run:
```powershell
pnpm --filter @ga10/web typecheck
```
Expected: PASS.

- [ ] **Step 3: Commit**

```powershell
git add apps/web/src/components/reports/docuseal/DocusealSignatureModal.tsx
git commit -m "feat(reports): DocuSeal signature modal (iframe + WS + polling)"
```

---

## Task 15: `signature-completed` landing page

**Files:**
- Create: `apps/web/src/app/[locale]/reports/signature-completed/page.tsx`

- [ ] **Step 1: Create the page**

Create `apps/web/src/app/[locale]/reports/signature-completed/page.tsx`:
```tsx
import { getTranslations } from 'next-intl/server';

export default async function SignatureCompletedPage() {
  const t = await getTranslations('reports.docuseal');
  return (
    <div
      style={{
        minHeight: '60vh',
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        gap: 12,
        textAlign: 'center',
        padding: 24,
      }}
    >
      <i className="pi pi-check-circle" style={{ fontSize: 48, color: '#16a34a' }} />
      <h1 style={{ fontSize: 20, fontWeight: 600, margin: 0 }}>{t('completedTitle')}</h1>
      <p style={{ color: '#475569', maxWidth: 420, margin: 0 }}>{t('completedBody')}</p>
    </div>
  );
}
```

> The real signed state is confirmed by the webhook + WS/polling — this page is just a friendly landing for DocuSeal's `completed_redirect_url`. The worker builds that URL without a locale prefix; next-intl's middleware redirects to the default locale.

- [ ] **Step 2: Typecheck**

Run:
```powershell
pnpm --filter @ga10/web typecheck
```
Expected: PASS.

- [ ] **Step 3: Commit**

```powershell
git add "apps/web/src/app/[locale]/reports/signature-completed/page.tsx"
git commit -m "feat(reports): DocuSeal signature-completed landing page"
```

---

## Task 16: Open the modal from `ReportViewer`

**Files:**
- Modify: `apps/web/src/components/reports/viewer/ReportViewer.tsx`

> The viewer already uses `useReport()` and shows an iframe when `status === 'done'` with a `downloadUrl`. We add: after a backend generation completes, check the signature status; if `pending`, open the modal. The `generatedReportId` isn't currently surfaced by `useReport` — the simplest non-invasive approach is to query the status endpoint by the report id the viewer already knows. If the viewer does not have the `generatedReportId`, expose it from `useReport` (it already receives `genData.generatedReportId`/`jobId`).

- [ ] **Step 1: Surface the report id from `useReport`**

In `apps/web/src/hooks/use-report.ts`, add `generatedReportId` to `UseReportResult` and set it when known (frontend branch and backend branch both have an id — for the backend branch it's `genData.generatedReportId`):
```typescript
export interface UseReportResult {
  generate: () => Promise<void>;
  status: 'idle' | 'generating' | 'done' | 'error';
  progress: number | null;
  downloadUrl: string | null;
  error: string | null;
  generatedReportId: string | null;
}
```
Add a `const [generatedReportId, setGeneratedReportId] = useState<string | null>(null);` and call `setGeneratedReportId(genData.generatedReportId ?? null)` right after `const genData = await genRes.json() ...`. Return it in the object.

- [ ] **Step 2: Open the modal in `ReportViewer`**

In `ReportViewer.tsx`, import the modal and add state:
```tsx
import { DocusealSignatureModal } from '@/components/reports/docuseal/DocusealSignatureModal';
```
Pull `generatedReportId` from the hook, and after `status === 'done'`, query the signature status once and open the modal when pending:
```tsx
const [sigModal, setSigModal] = useState<{ open: boolean; signUrl?: string }>({ open: false });

useEffect(() => {
  if (status !== 'done' || !generatedReportId) return;
  let cancelled = false;
  void (async () => {
    const res = await fetch(`/api/reports/signature/${generatedReportId}`);
    if (!res.ok || cancelled) return;
    const data = (await res.json()) as { status: string; signUrl?: string };
    if (data.status === 'pending') setSigModal({ open: true, signUrl: data.signUrl });
  })();
  return () => { cancelled = true; };
}, [status, generatedReportId]);
```
And render the modal (near the component's returned JSX root):
```tsx
{generatedReportId && (
  <DocusealSignatureModal
    generatedReportId={generatedReportId}
    initialSignUrl={sigModal.signUrl}
    visible={sigModal.open}
    onHide={() => setSigModal({ open: false })}
    onRetry={() => { setSigModal({ open: false }); void generate(); }}
  />
)}
```
(Ensure `useEffect`/`useState` are imported in the file.)

- [ ] **Step 3: Typecheck**

Run:
```powershell
pnpm --filter @ga10/web typecheck
```
Expected: PASS.

- [ ] **Step 4: Commit**

```powershell
git add apps/web/src/hooks/use-report.ts apps/web/src/components/reports/viewer/ReportViewer.tsx
git commit -m "feat(reports): open DocuSeal modal when a generated report needs signing"
```

---

## Task 17: Designer template toggle

**Files:**
- Modify: `apps/web/src/app/(dashboard)/reports/designer/[id]/page.tsx`
- Modify: `apps/web/src/components/reports/designer/DesignerWorkspace.tsx`
- Modify: `apps/web/src/components/reports/designer/toolbar/DesignerToolbar.tsx`

> There is no template-settings panel today (template-level fields are DB-only). We add a minimal toggle in the toolbar, persisted by a new server action that mirrors the existing `saveCanvas` action.

- [ ] **Step 1: Fetch the flag + add the server action (page)**

In `apps/web/src/app/(dashboard)/reports/designer/[id]/page.tsx`:
- Add `requiresDocusealSignature: true` to the `select` in the existing-template `findFirst`.
- Add a server action next to `saveCanvas`:
```typescript
  async function saveDocusealSignature(value: boolean): Promise<void> {
    'use server';
    await prisma.reportTemplate.update({
      where: { id },
      data: { requiresDocusealSignature: value, updatedAt: Date.now() / 1000 },
    });
  }
```
- Pass two new props to `<DesignerWorkspace>`:
```tsx
        requiresDocusealSignature={template.requiresDocusealSignature}
        onSaveDocusealSignature={saveDocusealSignature}
```

- [ ] **Step 2: Thread props through `DesignerWorkspace`**

In `DesignerWorkspace.tsx`:
- Extend `DesignerWorkspaceProps`:
```typescript
  requiresDocusealSignature?: boolean;
  onSaveDocusealSignature?: (value: boolean) => Promise<void>;
```
- Destructure them in the component signature.
- Add local state + handler:
```typescript
  const [requiresDocuseal, setRequiresDocuseal] = useState(requiresDocusealSignature ?? false);
  const handleToggleDocuseal = useCallback(async (value: boolean) => {
    setRequiresDocuseal(value);
    try {
      await onSaveDocusealSignature?.(value);
      toastRef.current?.show({ severity: 'success', detail: t('saved'), life: 1500 });
    } catch {
      setRequiresDocuseal((v) => !v); // revert on failure
    }
  }, [onSaveDocusealSignature, t]);
```
- Pass to the toolbar:
```tsx
        requiresDocusealSignature={requiresDocuseal}
        onToggleDocusealSignature={handleToggleDocuseal}
```

- [ ] **Step 3: Render the toggle in `DesignerToolbar`**

In `DesignerToolbar.tsx`:
- Import an overlay + input switch at the top:
```typescript
import { InputSwitch } from 'primereact/inputswitch';
```
- Extend `DesignerToolbarProps`:
```typescript
  requiresDocusealSignature?: boolean;
  onToggleDocusealSignature?: (value: boolean) => void;
```
- Add a translations hook scoped to docuseal (reuse the existing `useTranslations` in the file or add `const td = useTranslations('reports.docuseal');`).
- Render the switch in the toolbar's settings/right cluster (near the Publish controls), wrapped in an `OverlayPanel` gear button (the file already imports `OverlayPanel` and has the `Btn` helper):
```tsx
{/* DocuSeal signature setting */}
{(() => {
  const op = React.useRef<OverlayPanel>(null);
  return (
    <span style={{ position: 'relative', display: 'inline-flex' }}>
      <Btn icon="pi pi-pencil" severity="secondary" tooltip={td('settingLabel')} onClick={(e) => op.current?.toggle(e)} />
      <OverlayPanel ref={op} pt={{ content: { style: { padding: 12 } } }}>
        <label style={{ display: 'flex', alignItems: 'center', gap: 10, maxWidth: 280 }}>
          <InputSwitch
            checked={requiresDocusealSignature ?? false}
            onChange={(e) => onToggleDocusealSignature?.(Boolean(e.value))}
          />
          <span style={{ fontSize: 12 }}>{td('settingLabel')}</span>
        </label>
        <p style={{ fontSize: 11, color: '#64748b', margin: '8px 0 0', maxWidth: 280 }}>{td('settingHint')}</p>
      </OverlayPanel>
    </span>
  );
})()}
```

- [ ] **Step 4: Typecheck + lint**

Run:
```powershell
pnpm --filter @ga10/web typecheck; pnpm --filter @ga10/web lint
```
Expected: PASS.

- [ ] **Step 5: Commit**

```powershell
git add "apps/web/src/app/(dashboard)/reports/designer/[id]/page.tsx" apps/web/src/components/reports/designer/DesignerWorkspace.tsx apps/web/src/components/reports/designer/toolbar/DesignerToolbar.tsx
git commit -m "feat(reports): designer toggle to require DocuSeal signature per template"
```

---

## Task 18: AGENTS.md registration + module README note

**Files:**
- Modify: `apps/web/src/server/reports/AGENTS.md`

- [ ] **Step 1: Register the `docuseal/` subdirectory**

In `apps/web/src/server/reports/AGENTS.md`, add a row to the Subdirectories table:
```markdown
| `docuseal/` | — | External async signature via DocuSeal. `webhook-verify` (HMAC), `service` (`handleWebhook`/`getSignatureStatus`), `types` (zod). Submission CREATION lives in `apps/worker/src/jobs/docuseal/` (it owns the rendered PDF); the web side only handles the webhook + status query. |
```

- [ ] **Step 2: Add a dev-tunnel note**

Under the "Key data flow" section (or a new short note), add:
```markdown
### DocuSeal signature flow

```
worker report-generate.job → docuseal/submit (createSubmissionFromPdf) → ReportSignature(pending)
  → hub.emit user:<id> report:signature(pending)
DocuSeal → POST /api/reports/docuseal/webhook (HMAC) → docuseal/service.handleWebhook
  → download signed PDF + audit → MinIO reports/<id>.signed.pdf / .audit.pdf
  → ReportSignature(signed) → redis.publish report:signature:<id>
  → worker signature-broadcast → hub.emit user:<id> report:signature(signed)
```

**Dev:** the webhook needs a public URL. Expose the web app via ngrok/cloudflared and set that URL + `DOCUSEAL_WEBHOOK_SECRET` in the DocuSeal dashboard.
```

- [ ] **Step 3: Commit**

```powershell
git add apps/web/src/server/reports/AGENTS.md
git commit -m "docs(reports): register docuseal server module + flow"
```

---

## Task 19: E2E (route-mocked) signature flow

**Files:**
- Create: `apps/web/e2e/reports-docuseal.spec.ts`

> **Pattern source:** existing reports e2e + the Doc-Import route-mocked specs. Use the auth fixture (`e2e/fixtures.ts`). Mock `/api/reports/generate`, `/api/reports/status/*`, `/api/reports/download/*`, and `/api/reports/signature/*` so the test runs without DocuSeal or a worker.

- [ ] **Step 1: Write the spec**

Create `apps/web/e2e/reports-docuseal.spec.ts`:
```typescript
import { test, expect } from './fixtures';

// Route-mocked: drives the viewer → signature modal without a worker or DocuSeal.
test.describe('Reports — DocuSeal signature (route-mocked)', () => {
  test('modal appears pending then flips to signed with downloads', async ({ page }) => {
    const reportId = 'gr-e2e-1';

    await page.route('**/api/reports/generate', (r) =>
      r.fulfill({ json: { jobId: 'job1', generatedReportId: reportId, engine: 'backend' } }),
    );
    await page.route('**/api/reports/status/**', (r) =>
      r.fulfill({ json: { status: 'done', progress: 100, error: null } }),
    );
    await page.route('**/api/reports/download/**', (r) =>
      r.fulfill({ json: { downloadUrl: 'about:blank', expiresInSeconds: 300 } }),
    );

    // First signature poll → pending; subsequent → signed with download URLs.
    let polls = 0;
    await page.route(`**/api/reports/signature/${reportId}`, (r) => {
      polls += 1;
      if (polls <= 1) {
        return r.fulfill({ json: { status: 'pending', signUrl: 'about:blank' } });
      }
      return r.fulfill({
        json: {
          status: 'signed',
          signUrl: 'about:blank',
          signedDownloadUrl: 'about:blank',
          auditDownloadUrl: 'about:blank',
        },
      });
    });

    // Navigate to a viewer that generates `reportId`. Adjust the entry point to
    // a real seeded template/report viewer route in this app.
    await page.goto(`/reports`);

    // The modal should appear (pending), then the signed state after polling.
    await expect(page.getByText(/Sign report|Firmar/i)).toBeVisible({ timeout: 15000 });
    await expect(page.getByText(/Signed|Firmado/i)).toBeVisible({ timeout: 15000 });
    await expect(page.getByRole('button', { name: /Download signed|Descargar/i })).toBeVisible();
  });
});
```

> The exact entry route/interactions depend on where `ReportViewer` is reachable in the seeded app. Wire `page.goto(...)` + the trigger to a real seeded template (mirror the navigation used in `apps/web/e2e/reports.spec.ts`). Keep the route mocks above; they are the contract this feature must satisfy.

- [ ] **Step 2: Run the spec against the dev stack**

Run (requires the stack up + seeded, per `.claude/rules/testing.md`):
```powershell
pnpm --filter @ga10/web test:e2e e2e/reports-docuseal.spec.ts
```
Expected: PASS (pending modal → signed → download button visible). If the viewer entry point differs, fix `goto`/selectors until green — do not weaken the route-mock contract.

- [ ] **Step 3: Commit**

```powershell
git add apps/web/e2e/reports-docuseal.spec.ts
git commit -m "test(reports): e2e DocuSeal signature flow (route-mocked)"
```

---

## Task 20: Full verification sweep

- [ ] **Step 1: Run the full web + worker unit suites**

Run:
```powershell
pnpm --filter @ga10/web test; pnpm --filter @ga10/worker test
```
Expected: PASS (including all new docuseal/signature tests).

- [ ] **Step 2: Typecheck + lint both apps**

Run:
```powershell
pnpm --filter @ga10/web typecheck; pnpm --filter @ga10/worker typecheck; pnpm --filter @ga10/web lint
```
Expected: PASS.

- [ ] **Step 3: Confirm migration applies clean + seed works**

Run:
```powershell
pnpm --filter @ga10/web db:reset; pnpm --filter @ga10/web db:seed
```
Expected: PASS.

- [ ] **Step 4: Manual smoke (documented, optional in CI)**

With a DocuSeal account + tunnel configured: create a template, enable the toggle, generate a report → modal opens with the iframe → sign in DocuSeal → webhook fires → modal flips to signed with working downloads; verify `reports/<id>.signed.pdf` and `reports/<id>.audit.pdf` exist in MinIO and the `report_signature` row is `signed` with a `signedHash`.

- [ ] **Step 5: Finalize**

Use the `superpowers:finishing-a-development-branch` skill to decide merge/PR for `feat/reports-development`.

---

## Self-Review (run after the plan, before execution)

**Spec coverage** (against `2026-06-04-docuseal-report-signature-design.md`):
- §4.1 `ReportSignature` model → Task 1 ✓ · §4.2 template flag → Task 1 ✓ · §4.3 additive migration → Task 1 ✓
- §5 engine selection → Tasks 3–4 ✓
- §6 worker flow (resolve signer, base64, create submission, ReportSignature pending, WS, try/catch resilience, redirect URL) → Tasks 5–6 ✓
- §7 server module (`client`/`service`/`webhook-verify`) → split: client/submit in worker (Task 5), service/webhook-verify/types in web (Tasks 7–9). AGENTS.md registration → Task 18 ✓
- §8.1 webhook route (HMAC 401, completed/declined/expired, download + content-type, MinIO keys, status update, WS, idempotent) → Tasks 9–10 ✓ · §8.2 status endpoint (auth, presigned) → Task 11 ✓ · §8.3 completed page → Task 15 ✓
- §9 frontend (modal iframe + WS + 5s polling + signed downloads + error/retry; viewer integration; template toggle; i18n) → Tasks 13–17 ✓
- §10 DMS keys (`.pdf` intact, `.signed.pdf`, `.audit.pdf`) → Task 9 ✓
- §11 env vars → Task 0 ✓ · §13 `@docuseal/api` in worker → Task 0 ✓
- §12 error/state lifecycle → Tasks 5, 9, 10 ✓ · §14 testing (unit/integration/e2e) → Tasks 3,5,7,9,10,11,19 ✓
- §2 decisions A–E honored; §16 out-of-scope respected (PKI + `SignatureElement` untouched).

**Deviations (intentional, documented in-plan):**
1. Status endpoint path `/api/reports/signature/[generatedReportId]` instead of `/api/reports/[generatedReportId]/signature` (avoids dynamic/static sibling collision; both ends controlled).
2. Submission creation in the worker (not a web `service.createSignatureForReport`) — required by the web/worker process split; the web service still owns the webhook + status per the spec's module intent.
3. Web→client realtime via Redis publish + a worker subscriber (the WS server lives in the worker; web cannot emit directly). Matches the existing `theme-broadcast` pattern.
4. `ReportSignature.updatedAt` uses Prisma-native `@updatedAt` (cleaner for a new table) rather than the legacy `Float` convention.

**Open items to verify during execution (flagged inline):** exact web `redis` import path (Task 9 pre-step); whether the generate route's template fetch uses a `select` (Task 4 step 4); the client WS URL/path (Task 14); the viewer entry route for e2e (Task 19).
