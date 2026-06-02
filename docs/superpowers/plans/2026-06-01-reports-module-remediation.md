# Reports Module Remediation — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use `superpowers:subagent-driven-development` (recommended) or `superpowers:executing-plans` to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking. Every task is TDD: write the failing test (the contract) first, then implement to green.

**Goal:** Take the reconstructed Reports module from ~62% brief compliance to 100% by fixing every P0/P1/P2 finding in `REPORTS_MODULE_AUDIT.md`, with `typecheck`, `lint`, `vitest`, and a new Playwright reports suite green as hard gates after every task.

**Architecture:** Fix in dependency order — P0 (security + build + broken end-to-end flows) → P1 (high) → P2 (quality/parity). Each finding becomes one TDD task with a contract test. A new `e2e/reports.spec.ts` Playwright suite is the end-to-end gate; per-fix unit/integration tests (Vitest) are the close-in gates. No task is "done" until all four gates are green and the change is committed.

**Tech Stack:** Next.js 15 / React 19 / TS 5.7 · Prisma 6 · BullMQ + Puppeteer (worker) · @react-pdf · node-forge / @signpdf · Casbin · Vitest · Playwright · Biome.

---

## How to read & execute this plan

- **Source of truth for findings:** `REPORTS_MODULE_AUDIT.md` (same repo root). Each task cites its finding ID (P0-1, P1-3, …).
- **Branch:** keep working on `feat/reports-development`. Optionally create a worktree per phase via `superpowers:using-git-worktrees`.
- **Per task:** the executing subagent must `Read` every "Modify" file before editing (line numbers in this plan are from the audit snapshot and may drift). Use `superpowers:test-driven-development` for each task and `superpowers:systematic-debugging` if a test won't go green.
- **Two-stage review:** after each task, run `superpowers:requesting-code-review` (or the two-stage review built into `subagent-driven-development`) before moving on.

### Definition of Done (the four gates — run after EVERY task)

```powershell
cd D:\Tutator\gallium-10\apps\web
pnpm typecheck      # MUST be: exit 0, 0 errors
pnpm lint           # MUST NOT introduce new errors in touched files; target module-clean
pnpm test           # MUST be: all green (currently 951 pass — never regress)
pnpm test:e2e -- reports.spec.ts   # the new reports suite (added in Phase 0) MUST be green
```

A task that turns any currently-green gate red is not complete. The `verification-before-completion` skill governs all completion claims: **run the gate, read the output, then claim.**

### Compliance ledger (update as you go — target: every cell ✅)

| Phase | Findings | Gate to prove 100% |
|---|---|---|
| 0 Harness | gates exist + baseline green | typecheck 0, reports.spec.ts skeleton green, legacy spec removed |
| A (P0) | P0-1…P0-7 | RLS test, public-report E2E, sign integration test, multipage render test, param-validation test, storage-put test, typecheck 0 |
| B (P1) | P1-1…P1-9 | SSRF tests, vision policy test, casbin enforcement tests, webhook delivery test, formula wiring test, AST test, isLocal test, CSRF test, selector test |
| C (P2) | all P2 bullets | parity E2E + unit tests, lint 0, i18n scan clean |

---

# PHASE 0 — Establish the gates (do this FIRST)

No production fix lands without a harness to prove it. Phase 0 makes the gates real.

### Task 0.1: Make typecheck the blocking baseline (fix the 4 non-reports TS errors too)

The build is red for reasons partly outside the module, but a red build blocks every other task's gate. Fix all 9 so the baseline is green.

**Files:**
- Modify: `apps/web/src/app/api/reports/wizard/ai-suggest-columns/route.ts:43,46`
- Modify: `apps/web/src/components/reports/subscription/CronBuilder.tsx:335-336`
- Modify: `apps/web/src/components/reports/wizard/shared/CalcColumnDialog.tsx:181,420`
- Modify: `apps/web/src/components/DeleteConfirmDialog.tsx:31`
- Modify: `apps/web/src/server/queues/library-scan.queue.ts:17`
- Modify: `apps/web/src/server/services/library.service.ts:419`

- [ ] **Step 1: Capture the failing baseline**
  Run: `cd apps/web; pnpm typecheck`
  Expected: EXIT=1, the 9 errors listed in `REPORTS_MODULE_AUDIT.md §1.1`.

- [ ] **Step 2: Fix each error at the type boundary** (read each file first). Concretely:
  - `ai-suggest-columns/route.ts`: remove the `temperature` field from the `LlmCompletionRequest` object (it's not in the type), and read `.text`/`.content` off `LlmCompletionResult` instead of passing the result object where a `string` is expected.
  - `CronBuilder.tsx:335-336`: guard the array access (`parts[i]`) with a nullish check or `?? ''` before use — these are `possibly undefined` index reads.
  - `CalcColumnDialog.tsx:181,420`: narrow `string | undefined` / `ColumnInfo | undefined` with an early `if (!x) return` guard before the call. (This file is also rewritten in Task B-6; minimal guard here is fine.)
  - `DeleteConfirmDialog.tsx:31`: the PrimeReact `Button severity` union doesn't include `"primary"` — drop the `severity` prop or use a valid value (`"danger"`).
  - `library-scan.queue.ts:17`: `timeout` isn't a `DefaultJobOptions` key — move it under the job-level options or remove.
  - `library.service.ts:419`: the queue `.add(name, …)` name arg type mismatch — pass the correct literal job name string the queue expects.

- [ ] **Step 3: Verify green**
  Run: `pnpm typecheck`
  Expected: EXIT=0, no output errors.

- [ ] **Step 4: Commit**
  ```powershell
  git add -A
  git commit -m "fix(build): resolve 9 TypeScript errors blocking the build baseline"
  ```

**Skill/agent:** inline or one `general-purpose` subagent. Small, mechanical.

---

### Task 0.2: Remove the stale legacy E2E spec and scaffold the new reports suite

The only reports Playwright spec tests the deleted legacy module (`/api/reports/definitions/**`). Replace it with a real suite for the reconstructed module that the rest of the plan extends.

**Files:**
- Delete: `apps/web/e2e/report-designer.spec.ts`
- Create: `apps/web/e2e/reports.spec.ts`

- [ ] **Step 1: Delete the obsolete spec**
  ```powershell
  git rm apps/web/e2e/report-designer.spec.ts
  ```

- [ ] **Step 2: Write the new suite skeleton (smoke + slots the plan fills in)**
  Create `apps/web/e2e/reports.spec.ts`:
  ```typescript
  import { test, expect } from '@playwright/test';

  // Authenticated suite (uses e2e/.auth/admin.json via playwright.config projects).
  test.describe('Reports module', () => {
    test('templates list loads', async ({ page }) => {
      await page.goto('/reports/templates');
      await expect(page.getByRole('heading', { name: /template|plantilla/i }).first()).toBeVisible();
    });

    test('reports dashboard loads', async ({ page }) => {
      await page.goto('/reports');
      await expect(page).toHaveURL(/\/reports/);
      await expect(page.locator('body')).not.toContainText(/Application error|500/i);
    });

    test('designer opens for a seeded template', async ({ page }) => {
      await page.goto('/reports/templates');
      const firstRow = page.getByRole('row').nth(1);
      if (await firstRow.isVisible()) {
        await firstRow.click();
        await expect(page).toHaveURL(/\/reports\/designer\//);
      }
    });
  });
  ```

- [ ] **Step 3: Run the suite against a running stack**
  Run (with dev server + seeded DB up): `pnpm test:e2e -- reports.spec.ts`
  Expected: 3 smoke tests pass. If the stack isn't up, document the exact `docker compose up` + `pnpm db:seed` + `pnpm dev` steps in the spec header comment (per `testing.md` E2E rules).

- [ ] **Step 4: Commit**
  ```powershell
  git add -A
  git commit -m "test(reports): replace legacy designer e2e with reconstructed-module suite"
  ```

**Skill/agent:** `general-purpose` subagent. Model new tests on `e2e/beneficiaries.spec.ts`.

---

### Task 0.3: Add a CI-style aggregate gate script

**Files:**
- Modify: `apps/web/package.json` (scripts)

- [ ] **Step 1: Add an aggregate verify script**
  Add to `scripts`: `"verify:reports": "pnpm typecheck && pnpm lint && pnpm test && pnpm test:e2e -- reports.spec.ts"`

- [ ] **Step 2: Commit**
  ```powershell
  git add apps/web/package.json
  git commit -m "chore(reports): add verify:reports aggregate gate"
  ```

---

# PHASE A — P0 blockers (must all land before any release)

> Order matters: A-1 (RLS) and A-2 (already done in 0.1) unblock everything; do A-1 → A-3 → A-4 → A-5 → A-6 → A-7.

### Task A-1: Row-level security for `prisma-query` datasources  ·  finding P0-1  ·  🔴 CRITICAL

Close the cross-tenant PII leak. `executePrismaQuery` must receive the requesting user and apply office scoping for office-scoped models, matching the rest of the app (`resolveOfficeScope`).

**Files:**
- Modify: `apps/web/src/server/reports/prisma-query.ts:83-114` (add `ctx`/`userId` param + office filter)
- Modify: `apps/web/src/server/reports/datasource-resolver.ts:71-82` (pass user context through)
- Reference: `apps/web/src/server/services/office-scope.ts` (`resolveOfficeScope`/`narrowOfficeScope`)
- Test: `apps/web/src/server/reports/prisma-query.test.ts` (create)

- [ ] **Step 1: Write the failing contract test**
  Create `apps/web/src/server/reports/prisma-query.test.ts`:
  ```typescript
  import { describe, it, expect, vi, beforeEach } from 'vitest';

  // Mock prisma so we can assert the WHERE that reaches findMany.
  const findMany = vi.fn().mockResolvedValue([]);
  vi.mock('../prisma', () => ({ prisma: { beneficiary: { findMany: (...a: unknown[]) => findMany(...a) } } }));
  // A non-admin user scoped to office 'office-A'.
  vi.mock('../services/office-scope', () => ({
    resolveOfficeScope: vi.fn().mockResolvedValue({ isAdmin: false, officeIds: ['office-A'] }),
  }));

  import { executePrismaQuery } from './prisma-query';

  describe('executePrismaQuery RLS', () => {
    beforeEach(() => findMany.mockClear());

    it('injects the user office filter for office-scoped models', async () => {
      await executePrismaQuery(
        { model: 'beneficiary', where: { softDelete: false } },
        {},
        { userId: 'user-1' }, // NEW context arg
      );
      const arg = findMany.mock.calls[0][0];
      expect(arg.where.officeId).toEqual({ in: ['office-A'] });
      expect(arg.where.softDelete).toBe(false);
    });

    it('does not let a user-supplied where override the office filter', async () => {
      await executePrismaQuery(
        { model: 'beneficiary', where: { officeId: 'office-B' } },
        {},
        { userId: 'user-1' },
      );
      const arg = findMany.mock.calls[0][0];
      expect(arg.where.officeId).toEqual({ in: ['office-A'] }); // forced, not office-B
    });
  });
  ```

- [ ] **Step 2: Run — expect FAIL** (`executePrismaQuery` has 2 args, no ctx; no office filter)
  Run: `pnpm test prisma-query.test.ts`
  Expected: FAIL (wrong arity / `officeId` undefined).

- [ ] **Step 3: Implement.** Change `executePrismaQuery(config, params, ctx: { userId: string })`. After building `where`, if `ALLOWED_MODELS[model]` is office-scoped, call `resolveOfficeScope(prisma, ctx.userId)`; if not admin, **force** `where.officeId = { in: officeIds }` (overwriting any client value). Thread `ctx` from `datasource-resolver.ts:71-82` (it already has the user; pass `{ userId }`). For the public path (`generate/public`), pass a context that resolves to `officeIds: []` so non-admin public sees nothing (fail-closed).

- [ ] **Step 4: Run — expect PASS.** Run: `pnpm test prisma-query.test.ts` → PASS.

- [ ] **Step 5: Gates + commit**
  ```powershell
  pnpm typecheck; pnpm test
  git add -A
  git commit -m "fix(reports): enforce office-scope RLS on prisma-query datasources (P0-1)"
  ```

**Skill/agent:** `general-purpose` subagent + `superpowers:test-driven-development`. Security-critical → follow with `superpowers:requesting-code-review`.

---

### Task A-2: Build compiles  ·  finding P0-2

**Already completed in Task 0.1.** Verify the gate is still green before proceeding: `pnpm typecheck` → EXIT=0. If A-1 introduced a type error, fix here.

---

### Task A-3: Make public reports reachable + watermark + hiddenFields + captcha  ·  finding P0-3

**Files:**
- Modify: `apps/web/middleware.ts:16-41` (PUBLIC_PATHS)
- Modify: `apps/web/src/app/api/reports/generate/public/route.ts` (backend engine + service account + watermark + hiddenFields + captcha)
- Modify: `apps/web/src/server/reports/engine/frontend-engine.ts` (accept `watermark` + `hiddenElementIds` options) OR route to backend engine
- Modify: `apps/web/src/app/public-reports/[slug]/PublicReportViewer.tsx` (real captcha gate when `requireCaptcha`)
- Test: `apps/web/e2e/reports.spec.ts` (add public-access test, anonymous context)
- Test: `apps/web/src/app/api/reports/generate/public/route.test.ts` (create — hiddenFields/watermark)

- [ ] **Step 1: Write the failing E2E test (anonymous access)** — append to `reports.spec.ts`:
  ```typescript
  test.describe('Public reports (no auth)', () => {
    test('anonymous visitor reaches a published public report (not redirected to login)', async ({ browser }) => {
      const ctx = await browser.newContext({ storageState: { cookies: [], origins: [] } });
      const page = await ctx.newPage();
      const res = await page.goto('/public-reports/demo-public'); // seed a public template (Task C-12)
      expect(res?.status()).toBeLessThan(400);
      await expect(page).not.toHaveURL(/\/login/);
      await ctx.close();
    });
  });
  ```

- [ ] **Step 2: Write the failing unit test for hiddenFields/watermark** — `generate/public/route.test.ts`:
  ```typescript
  import { describe, it, expect, vi } from 'vitest';
  // Assert the engine is called with watermark text and that hiddenFields are removed from the canvas.
  // (Mock the engine; assert the canvas passed has no element whose id is in publicConfig.hiddenFields,
  //  and that options.watermark === 'Copia no oficial' when showWatermark is true.)
  it.todo('strips hiddenFields and applies watermark for public generation');
  ```
  Replace the `it.todo` with a concrete assertion once you read the route's engine-call signature.

- [ ] **Step 3: Run — expect FAIL** (redirect to /login; engine called without watermark).

- [ ] **Step 4: Implement.**
  - Add to `PUBLIC_PATHS`: `'/public-reports'`, `'/api/reports/generate/public'`, `'/api/reports/download/public'`.
  - In `generate/public/route.ts`: use the **backend** engine path (enqueue + service account identity, not the inline frontend engine) per §13.2; before rendering, remove canvas elements whose id ∈ `publicConfig.hiddenFields`; pass `watermark: 'Copia no oficial'` when `showWatermark`; if `requireCaptcha`, require a verified captcha token (gate in the viewer + verify server-side).
  - In the engine, honor a `watermark` option (diagonal repeated text layer) and a `hiddenElementIds` filter.

- [ ] **Step 5: Run — expect PASS** for both tests.

- [ ] **Step 6: Gates + commit**
  ```powershell
  pnpm typecheck; pnpm test; pnpm test:e2e -- reports.spec.ts
  git add -A
  git commit -m "fix(reports): make public reports reachable + watermark + hiddenFields + captcha (P0-3)"
  ```

**Skill/agent:** `general-purpose` subagent. The middleware change is security-sensitive → `superpowers:requesting-code-review`.

---

### Task A-4: Fix digital signature end-to-end  ·  finding P0-4

**Files:**
- Modify: `apps/worker/src/jobs/report-generate.job.ts:218-257` (persist `signedAt`/`signerUserId`; use the signer's returned hash)
- Modify: `apps/web/middleware.ts` (allow worker → `/api/reports/internal/sign`) OR change the worker to call the signer module directly instead of over HTTP
- Reference: `apps/web/src/server/reports/pki/verifier.ts:31`, `signer.ts`
- Test: `apps/web/src/server/reports/pki/verifier.test.ts` (create)

- [ ] **Step 1: Write the failing contract test (verifier recognizes a signed report)** — `verifier.test.ts`:
  ```typescript
  import { describe, it, expect, vi } from 'vitest';
  const findUnique = vi.fn();
  vi.mock('../../prisma', () => ({ prisma: { generatedReport: { findUnique: (...a:unknown[]) => findUnique(...a) }, signatureAuditLog: { findFirst: vi.fn().mockResolvedValue({ certificateSerial: 'S1' }) }, revokedCertificate: { findFirst: vi.fn().mockResolvedValue(null) } } }));
  import { verifyDocumentByHash } from './verifier';
  it('reports a signed document as valid when signedAt + audit log exist', async () => {
    findUnique.mockResolvedValue({ id: 'g1', hash: 'h', signedAt: new Date(), signerUserId: 'u1' });
    const r = await verifyDocumentByHash('h');
    expect(r.valid).toBe(true);
  });
  ```

- [ ] **Step 2: Run — expect FAIL** (today the worker never sets `signedAt`, but this unit test of the verifier itself should already pass IF the data has signedAt; the real fix is in the worker). Adjust: the contract that fails is an **integration** assertion that the worker writes `signedAt`. Add to the worker test below.

- [ ] **Step 3: Write the worker-persistence test** — `apps/worker/src/jobs/report-generate.signed.test.ts`:
  Assert that after the signing branch, `prisma.generatedReport.update` is called with `data` containing `signedAt` (a Date) and `signerUserId` (the user). Mock prisma + the sign call.

- [ ] **Step 4: Run — expect FAIL** (update payload lacks `signedAt`/`signerUserId`).

- [ ] **Step 5: Implement.**
  - In the worker's signing branch: after obtaining `{ signedPdf, hash }` from the signer, set `signedAt: new Date()`, `signerUserId: <user>`, and store the signer's `hash` (don't recompute a second hash in a second place).
  - Unblock the worker→sign call: simplest correct fix is to **call the signer module in-process from the worker** (import `signPdfReport`) instead of HTTP, OR add `/api/reports/internal/sign` to a server-to-server allowlist that accepts `x-internal-secret` (timing-safe) without the staff cookie. Prefer in-process (removes the middleware coupling entirely).

- [ ] **Step 6: Run — expect PASS** for both tests.

- [ ] **Step 7: Gates + commit**
  ```powershell
  pnpm typecheck; pnpm test
  git add -A
  git commit -m "fix(reports): persist signedAt/signerUserId and unblock signing path (P0-4)"
  ```

**Skill/agent:** `general-purpose` subagent + `superpowers:systematic-debugging` (signing is fiddly). Crypto-adjacent → `superpowers:requesting-code-review`.

---

### Task A-5: Backend engine renders all pages + all element types + DOCX  ·  finding P0-5

**Files:**
- Create: `apps/web/src/server/reports/engine/backend-engine.ts` (shared canvas→HTML, all pages/types) — eliminates the worker's divergent copy
- Modify: `apps/worker/src/jobs/report-generate.job.ts:74-189` (use the shared renderer; implement DOCX or route correctly)
- Reference: `apps/web/src/server/reports/engine/frontend-engine.ts` (element coverage parity), `docx-engine.ts`
- Test: `apps/web/src/server/reports/engine/backend-engine.test.ts` (create)

- [ ] **Step 1: Write the failing test** — `backend-engine.test.ts`:
  ```typescript
  import { describe, it, expect } from 'vitest';
  import { canvasToHtml } from './backend-engine';
  const canvas = { pages: [
    { size:'A4', orientation:'portrait', margins:{top:0,right:0,bottom:0,left:0}, elements:[{ id:'t1', type:'text', x:0,y:0,w:100,h:20, visible:true, props:{ content:'Hi {{name}}' } }] },
    { size:'A4', orientation:'portrait', margins:{top:0,right:0,bottom:0,left:0}, elements:[{ id:'c1', type:'chart', x:0,y:0,w:200,h:120, visible:true, props:{ chartType:'bar' } }] },
  ]};
  it('renders ALL pages, not just the first', () => {
    const html = canvasToHtml(canvas as never, { name: ['Ada'] } as never);
    expect((html.match(/data-page-/g) ?? []).length).toBe(2);
  });
  it('renders chart/qr/barcode/signature elements (no silent empty)', () => {
    const html = canvasToHtml(canvas as never, {} as never);
    expect(html).toMatch(/chart|svg|canvas/i); // chart element produced markup
  });
  ```

- [ ] **Step 2: Run — expect FAIL** (no `backend-engine.ts`; old code only renders `pages[0]`).

- [ ] **Step 3: Implement** `backend-engine.ts` with a page loop over `canvas.pages` and an element map covering all 10 types (mirror frontend-engine's coverage: text w/ `{{token}}` interpolation, table w/ groupBy+totals, chart→SVG, qr→data URI, barcode→real SVG, signature placeholder, page-number, image, conditional, subreport). Import `@ga10/shared` canvas types instead of the local "simplified" copies. Update the worker to call it. Implement DOCX in the worker via `docx-engine.ts` (or route docx-backend jobs to a docx path) so it never `throw`s "not yet implemented".

- [ ] **Step 4: Run — expect PASS.**

- [ ] **Step 5: Gates + commit**
  ```powershell
  pnpm typecheck; pnpm test
  git add -A
  git commit -m "feat(reports): shared backend-engine renders all pages/types + worker DOCX (P0-5)"
  ```

**Skill/agent:** `general-purpose` subagent (largest P0 task). Consider splitting element-map parity into a follow-up if it grows.

---

### Task A-6: Enforce `buildParamsValidator` on real generation endpoints  ·  finding P0-6

**Files:**
- Modify: `apps/web/src/app/api/reports/generate/route.ts` (validate params vs template ParameterDef)
- Modify: `apps/web/src/app/api/reports/generate/public/route.ts`
- Modify: `apps/web/src/app/api/reports/v1/[slug]/route.ts`, `v1/[slug]/async/route.ts`
- Reference: `apps/web/src/server/reports/params-validator.ts`
- Test: `apps/web/src/app/api/reports/generate/route.test.ts` (create or extend)

- [ ] **Step 1: Write the failing test** — assert that posting a param of the wrong type (e.g. `beneficiaryId: 123` where the template declares `String`, or an undeclared field) returns 400 (ValidationError), and that a valid payload passes. Mock template lookup to return a `parameters` array.

- [ ] **Step 2: Run — expect FAIL** (route accepts `z.record(z.unknown())`).

- [ ] **Step 3: Implement** — after loading the template, build `buildParamsValidator(template.parameters)` and `.parse(body.params)` before resolving datasources; map failures to `error(400, 'invalid', …)`. Apply in all four routes.

- [ ] **Step 4: Run — expect PASS.**

- [ ] **Step 5: Gates + commit**
  ```powershell
  pnpm typecheck; pnpm test
  git add -A
  git commit -m "fix(reports): validate params against template schema on all generate endpoints (P0-6)"
  ```

---

### Task A-7: Upload the buffer before recording `filePath`  ·  finding P0-7

**Files:**
- Modify: `apps/web/src/app/api/reports/v1/[slug]/route.ts:88-92`
- Modify: `apps/web/src/app/api/reports/generate/public/route.ts:112-113`
- Reference: `apps/web/src/app/api/reports/generate/route.ts:110-116` (correct `storage.put` pattern)
- Test: `apps/web/src/app/api/reports/v1/[slug]/route.test.ts` (create)

- [ ] **Step 1: Write the failing test** — mock `storage`; assert `storage.put` is called with the generated buffer before `prisma.generatedReport.create/update` writes `filePath`. Today only `presign` is called.

- [ ] **Step 2: Run — expect FAIL** (`storage.put` never called).

- [ ] **Step 3: Implement** — replace the discarded `presign('put')` with an actual `await storage.put(s3Key, buffer, contentType)` (mirror `generate/route.ts`). Only write `filePath` after a successful put.

- [ ] **Step 4: Run — expect PASS.**

- [ ] **Step 5: Gates + commit**
  ```powershell
  pnpm typecheck; pnpm test
  git add -A
  git commit -m "fix(reports): upload buffer to storage before recording filePath (P0-7)"
  ```

**Phase A exit gate:** `pnpm verify:reports` green + manually re-confirm P0-1..P0-7 rows in the audit ledger are ✅.

---

# PHASE B — P1 high priority

### Task B-1: Harden SSRF validation  ·  finding P1-1

**Files:**
- Modify: `apps/web/src/server/reports/datasource-resolver.ts:7-14,88,105`
- Modify: `apps/web/src/app/api/reports/wizard/rest-fetch/route.ts:18-41` (remove the `NODE_ENV` gate)
- Test: `apps/web/src/server/reports/ssrf.test.ts` (create)

- [ ] **Step 1: Write the failing test** — `ssrf.test.ts`:
  ```typescript
  import { describe, it, expect } from 'vitest';
  import { validateDatasourceUrl } from './datasource-resolver';
  const blocked = ['http://localhost/x','http://127.0.0.1/','http://[::1]/','http://0.0.0.0/','http://169.254.169.254/latest/meta-data/','http://2130706433/','http://0x7f000001/','http://10.0.0.5/','http://192.168.1.1/'];
  it.each(blocked)('blocks %s', (u) => { expect(() => validateDatasourceUrl(u)).toThrow(); });
  it('allows a public host', () => { expect(() => validateDatasourceUrl('https://api.example.com/x')).not.toThrow(); });
  ```

- [ ] **Step 2: Run — expect FAIL** (regex misses IPv6/`0.0.0.0`/numeric IPs).

- [ ] **Step 3: Implement** — parse with `new URL`, reject non-http(s), resolve/normalize the host: block loopback, `0.0.0.0`, link-local `169.254/16`, private ranges (`10/8`,`172.16/12`,`192.168/16`), IPv6 `::1`/ULA, and numeric-encoded IPv4 (decimal/hex/octal). Set `redirect: 'manual'` on the fetch and re-validate any redirect `Location`. Remove the `NODE_ENV==='production'` gate in `rest-fetch`.

- [ ] **Step 4: Run — expect PASS.** Gates + commit:
  ```powershell
  pnpm typecheck; pnpm test
  git add -A; git commit -m "fix(reports): robust SSRF guard (IPv6/numeric/redirects), always-on (P1-1)"
  ```

---

### Task B-2: Route AI Vision through provider policy + ai_prompt_log + rasterize  ·  finding P1-2

**Files:**
- Modify: `apps/web/src/server/reports/ai/template-recognizer.ts:1,21` (use `src/server/ai/providers/policy.ts`, no hardcoded model, log to `ai_prompt_log`)
- Modify: `apps/web/src/app/api/reports/ai/recognize-template/route.ts:10,41-44` (PDF/DOCX→PNG; widen ALLOWED_MIME or rasterize)
- Test: `apps/web/src/server/reports/ai/template-recognizer.test.ts` (create)

- [ ] **Step 1: Write the failing test** — assert the recognizer calls the provider-policy client (mock `getClientForTask`) and NOT `new OpenAI(...)`, passes no hardcoded `'gpt-4o'`, and writes an `ai_prompt_log` row with a `feature: 'reports:recognize-template'` tag. Assert a Zod schema validates the parsed canvasJson.

- [ ] **Step 2: Run — expect FAIL.**

- [ ] **Step 3: Implement** — replace the direct OpenAI call with the policy client; tag + log the prompt; add Zod validation of the model's JSON; rasterize PDF (first page→PNG) and DOCX (→PDF→PNG) before sending, or explicitly reject DOCX with a clear error if rasterization is deferred (document the limit per `verification-before-completion` "no silent caps").

- [ ] **Step 4: Run — expect PASS.** Gates + commit:
  ```powershell
  git add -A; git commit -m "fix(reports): AI vision via provider policy + prompt log + rasterize (P1-2)"
  ```

---

### Task B-3: Enforce the 6 unused Casbin tuples in the service layer + fix claim shape  ·  finding P1-3

**Files:**
- Modify: `apps/web/src/app/api/reports/subscriptions/route.ts`, `[id]/route.ts` (enforce `report:schedule`)
- Modify: `apps/web/src/app/api/reports/api-keys/route.ts`, `[id]/route.ts` (enforce `report:apikey` via service, not coarse role check)
- Modify: broadcasting routes (`report:broadcast`), public-config routes (`report:public`), PKI routes (`report:pki`), datasource routes (`datasource:*`)
- Modify: `apps/web/src/app/api/reports/templates/[id]/route.ts:30`, `publish/route.ts:28` (replace ad-hoc role checks with `enforceForUser`)
- Fix claim shape: standardize `role:admin` vs `admin` (audit `download/[jobId]/route.ts:28` vs `templates/[id]/route.ts:30`)
- Reference: `apps/web/src/server/auth/acl.ts`, `report-marketplace.service.ts` (the correct `requireX` pattern)
- Test: per-route Vitest tests asserting `403 ForbiddenError` for a role without the tuple, `200/2xx` for one with it.

- [ ] **Step 1: Write failing tests** — for each subsystem, a test: viewer role calling a `write`/`admin` endpoint → 403; the authorized role → allowed. Mock `enforceForUser`.

- [ ] **Step 2: Run — expect FAIL** (subscriptions/api-keys don't call `enforce`).

- [ ] **Step 3: Implement** — add `requireSchedule/requireBroadcast/requirePublic/requirePki/requireApiKey/requireDatasourceAdmin` helpers (mirroring `requireMarketplaceRead`) and call them in the services; remove inline route role checks. Confirm the JWT claim format once and use it consistently.

- [ ] **Step 4: Run — expect PASS.** Gates + commit:
  ```powershell
  git add -A; git commit -m "fix(reports): enforce all report:* casbin tuples in service layer (P1-3)"
  ```

**Skill/agent:** `general-purpose` subagent; security → `superpowers:requesting-code-review`.

---

### Task B-4: Webhook delivery for subscriptions + wire delivery modules + runAsService/nextRunAt/skipped  ·  finding P1-4

**Files:**
- Modify: `apps/worker/src/jobs/report-subscription.job.ts:102-170` (webhook branch; `skipped` row; `nextRunAt`; `runAsService` service account)
- Modify: `apps/web/src/server/reports/delivery/email.ts`, `webhook.ts` (use these instead of inline; HMAC sign) OR delete and consolidate
- Reference: `apps/worker/src/jobs/report-broadcast.job.ts` (inline delivery to replace)
- Test: `apps/worker/src/jobs/report-subscription.delivery.test.ts` (create)

- [ ] **Step 1: Write failing tests** — (a) a subscription with `channel: 'webhook'` triggers an HMAC-signed POST to `webhookUrl`; (b) an inactive subscription run records a `SubscriptionExecution { status: 'skipped' }`; (c) after a run, `nextRunAt` is written; (d) `runAsService: true` resolves data via the service account, not `sub.userId`.

- [ ] **Step 2: Run — expect FAIL.**

- [ ] **Step 3: Implement** — add the webhook delivery branch (reuse `delivery/webhook.ts` with HMAC `X-Ga10-Signature`); record `skipped`; compute and persist `nextRunAt` from the repeatable's cron + tz (`date-fns-tz`); implement a service-account identity when `runAsService`. Delete the now-dead duplicate `delivery/*` if you inline, or switch both jobs to the shared modules (preferred — single source).

- [ ] **Step 4: Run — expect PASS.** Gates + commit:
  ```powershell
  git add -A; git commit -m "fix(reports): subscription webhook delivery + skipped/nextRunAt/runAsService (P1-4)"
  ```

---

### Task B-5: Wire the formula engine + transformer pipeline + real system variables  ·  finding P1-5

**Files:**
- Modify: `apps/web/src/server/reports/engine/frontend-engine.ts` + `backend-engine.ts` (call `resolveElementFormulas` during render)
- Modify: `apps/web/src/server/reports/formula/engine.ts` (return `FormulaResult { value, error? }`)
- Modify: `apps/web/src/server/reports/datasource-resolver.ts` (apply `transformer[]` steps; inject real `currentUser/reportId/reportHash/verifyUrl/page/totalPages`)
- Modify: `apps/web/src/app/api/reports/generate/route.ts:69` (pass the `sys` object)
- Test: `apps/web/src/server/reports/formula/engine.test.ts` (extend), `datasource-resolver.test.ts` (create)

- [ ] **Step 1: Write failing tests** — (a) `evaluateFormula('SUM(...)')` returns `{ value }` and a bad formula returns `{ value: undefined, error }` (no throw); (b) the engine output for an element with a `formula` contains the computed value; (c) `resolveTemplateData` injects a non-empty `currentUser.id` and `reportId` when given `sys`.

- [ ] **Step 2: Run — expect FAIL** (engine throws / has no importers; sys empty).

- [ ] **Step 3: Implement** — change `evaluateFormula` to the `FormulaResult` contract; call `resolveElementFormulas` from the render path; execute `transformer[]` steps in the resolver; have `generate/route.ts` build and pass `sys` (currentUser from claims, reportId from the GeneratedReport, reportHash, verifyUrl from `REPORT_VERIFY_BASE_URL`).

- [ ] **Step 4: Run — expect PASS.** Gates + commit:
  ```powershell
  git add -A; git commit -m "fix(reports): wire formula engine + transformers + real system vars (P1-5)"
  ```

---

### Task B-6: Replace `new Function` with the AST DSL evaluator  ·  finding P1-6

**Files:**
- Modify: `apps/web/src/components/reports/wizard/shared/CalcColumnDialog.tsx:197-202`
- Reference: `packages/shared/src/dsl/parser.ts` (existing eval-free evaluator)
- Test: `apps/web/src/components/reports/wizard/shared/CalcColumnDialog.test.tsx` (create or extend)

- [ ] **Step 1: Write failing test** — assert a calc expression like `{{a}} + {{b}}` evaluates via the DSL parser and that an attempt to use `constructor`/`new Function` content is rejected (no global access). Assert `new Function` is not used (e.g. spy that the dangerous path is gone — or simply that the parser is invoked).

- [ ] **Step 2: Run — expect FAIL.**

- [ ] **Step 3: Implement** — replace the `new Function(...)` preview evaluation with the `packages/shared/src/dsl/parser.ts` evaluator over the row object. Remove the permissive regex.

- [ ] **Step 4: Run — expect PASS.** Gates + commit:
  ```powershell
  git add -A; git commit -m "fix(reports): evaluate calc columns via AST DSL, drop new Function (P1-6)"
  ```

---

### Task B-7: `isLocal` producer + history display (hash/signature/share/duplicate)  ·  finding P1-7

**Files:**
- Modify: the frontend-engine generation path / `use-report.ts` to create a `GeneratedReport { isLocal: true }` (no filePath) for client-side generation
- Modify: `apps/web/src/components/reports/viewer/GeneratedReportList.tsx` (render hash, signature status, share + duplicate-params actions)
- Test: `apps/web/src/components/reports/viewer/GeneratedReportList.test.tsx` (extend)

- [ ] **Step 1: Write failing tests** — (a) a frontend-engine generation records a `GeneratedReport` with `isLocal: true` and no `filePath`; (b) the list shows the sha256 hash and a "Firmado/No firmado" badge when `signedAt` is set; (c) "Duplicar parámetros" and "Compartir" actions render.

- [ ] **Step 2: Run — expect FAIL.**

- [ ] **Step 3: Implement** — write the local history row on client generation; add the hash column, signature badge, share (copy link / `/verify/{hash}`), and duplicate-params (prefill generate) actions.

- [ ] **Step 4: Run — expect PASS.** Gates + commit:
  ```powershell
  git add -A; git commit -m "fix(reports): local history producer + hash/signature/share/duplicate actions (P1-7)"
  ```

---

### Task B-8: CSRF on authenticated mutating endpoints  ·  finding P1-8

**Files:**
- Modify: `apps/web/src/app/api/reports/wizard/finish/route.ts:54`, `datasources/preview/route.ts:62`, `queries/route.ts:13` (`csrf: true` for POST mutations)
- Test: per-route test asserting a POST without `X-CSRF-Token` → 403.

- [ ] **Step 1: Write failing test** — POST to `wizard/finish` without CSRF header → 403. **Step 2:** Run → FAIL (currently `csrf:false`). **Step 3:** set `csrf: true` (default for mutations) — keep `false` only on genuinely read-only POSTs after confirming they don't mutate. **Step 4:** Run → PASS.
- [ ] **Commit:** `git commit -am "fix(reports): require CSRF on authenticated mutating endpoints (P1-8)"`

---

### Task B-9: `selectEngine` honors `hasComplexCharts` + provide `dataRowCount`  ·  finding P1-9

**Files:**
- Modify: `apps/web/src/server/reports/engine/engine-selector.ts:14-27`
- Modify: callers `generate/route.ts:75-81`, `v1/[slug]/route.ts:71`, `v1/[slug]/async/route.ts:76` (compute & pass `dataRowCount` from resolved data)
- Test: `apps/web/src/server/reports/engine/engine-selector.test.ts` (create)

- [ ] **Step 1: Write failing test:**
  ```typescript
  import { selectEngine } from './engine-selector';
  it('forces backend on complex charts', () => { expect(selectEngine({ hasComplexCharts: true })).toBe('backend'); });
  it('forces backend over 500 rows', () => { expect(selectEngine({ dataRowCount: 501 })).toBe('backend'); });
  ```
- [ ] **Step 2:** Run → FAIL. **Step 3:** add `hasComplexCharts` to the `if`; compute total resolved-row count in callers and pass `dataRowCount`. **Step 4:** Run → PASS.
- [ ] **Commit:** `git commit -am "fix(reports): selectEngine honors complex charts + row count (P1-9)"`

**Phase B exit gate:** `pnpm verify:reports` green; B ledger ✅.

---

# PHASE C — P2 parity & quality (batched)

Group related polish into cohesive tasks; each still ends with the four gates green. Each batch gets one fresh subagent.

### Task C-1: Canvas ↔ PDF fidelity parity (the visual contract)
Fix: barcode PDF real barcode (not text), signature PDF honors props, page-number honors prefix/suffix/format, conditional PDF evaluates the condition, dynamic qr/image/text `{{tokens}}` resolved. Add a Vitest snapshot/assertion per element type that the PDF render contains the resolved value. Reference `frontend-engine.ts:197-234,488-494`. Also reconcile the canvas-editor prop keys with the PDF reader keys (qr/image/page-number/conditional). **Gate test:** `frontend-engine.parity.test.ts`.

### Task C-2: Table features — `groupBy` + real `showTotals` + `theme` + custom page size
Implement grouping, computed totals (sum of numeric columns), wire `CanvasState.theme`, and the custom `{width,height}` page size. Tests in `TableElement.test.tsx` + engine tests. Reference `TableElement.tsx:113-121`, `reports.ts:65,91`.

### Task C-3: Data Lineage panel — full §17 chain
Pass `datasources` into `DataLineagePanel`; trace `binding → datasource(type/config) → formula/transform → format`; derive real `health`. Component test asserting the panel shows the datasource type and applied formula for a bound element. Reference `DataLineagePanel.tsx`, `DesignerWorkspace.tsx:278-283`.

### Task C-4: Live Preview dimming + manual real-mode
Add reduced-opacity overlay on non-selected elements (§18); make real mode strictly manual (remove auto-fetch on mode switch). Component test. Reference `LivePreviewPanel.tsx:239-268,406`.

### Task C-5: PKI admin panel — init/issue/revoke/CRL + casing bug + 501 stub
Wire real init (call `initializeRootCA`/intermediate from the panel, not just a CLI ack), issue/revoke user certs, a CRL endpoint/download; fix `c.type === 'ROOT_CA'` vs `'root-ca'` (`page.tsx:20`); implement `/api/reports/verify/[hash]/route.ts` (currently 501) or remove it in favor of the page. E2E: PKI panel shows "initialized" after init. Reference audit §3 P2.

### Task C-6: Per-template verify mode (preview vs confirm-only) — §8.5
Add a `verifyMode`/`showPreview` field to `ReportTemplate` (Prisma migration via `add-prisma-migration` skill) and honor it on `/verify/[hash]`. Migration + page test.

### Task C-7: Queue monitor — avg generation time, active workers + progress, (cache after C-9)
Add the missing real metrics to `admin/metrics/route.ts` (avg duration per report type from `generated_report`; active workers + current job progress from BullMQ). Test the metrics route returns the new fields. Reference audit §20.

### Task C-8: ReportViewer `inline` mode — §9.3
Add the `inline` mode (iframe or DOM render). Component test for all three modes. Reference `ReportViewer.tsx:17`.

### Task C-9: Report output cache (`REPORT_CACHE_TTL`) — §21/§23
Implement Redis caching of report outputs keyed by `(templateId, params hash)` with `REPORT_CACHE_TTL`; expose hit/miss to the monitor (closes C-7's cache metric). Test cache hit path. Reference audit §7 P2.

### Task C-10: XSS sanitization (worker HTML + v1 preview)
Escape/sanitize all interpolated data and param values before HTML (worker `:100,103,115`; `v1/[slug]/preview:55,72-73`) using `isomorphic-dompurify` (per `security.md`). Test with a `<script>` payload param → escaped output.

### Task C-11: UI/editor polish
Fix: undo stack pollution (don't `pushHistory` on `SET_SELECTION`/`SET_BOUNDING_BOX_SELECTION`), `LayersPanel` drag-to-reorder, context-menu "Seleccionar todo" (currently deselects, `CanvasContextMenu.tsx:200`), `ImageElement` drop-upload persistence (`:30-31`), group/align/z-order acting on header/footer zones. Component tests per fix.

### Task C-12: Seeded example reports correctness — §27
Fix `seed.ts`: ficha → `engine:'frontend'` + a real `image` element; roster → `engine:'auto'`; constancia → `requiresSignature: true`, real `{{verifyUrl}}/{{reportHash}}` QR; add a `demo-public` published public template (used by Task A-3's E2E). Also fix the `seed.ts` `noNonNullAssertion` lint errors. Re-run `pnpm db:seed`; E2E asserts ficha downloads a PDF and constancia routes to backend+PKI.

### Task C-13: i18n + dead-code + type-model cleanup
Replace hardcoded Spanish strings in `TemplatesTable.tsx` with `useTranslations()` (use `add-translation-key` skill, propagate 7 languages); delete dead modules (`delivery/*` if consolidated, `scheduler/date-params.ts`, `broadcaster.updateBroadcastProgress`, `shared/types/report-canvas.ts`); resolve `REPORT_CACHE_TTL` doc; spoof-proof `getClientIp`. **Gate:** `pnpm lint` → 0 errors (module), grep for hardcoded strings clean.

**Phase C exit gate:** `pnpm verify:reports` green **and** `pnpm lint` → 0 errors **and** every audit finding row ✅.

---

## Final acceptance (100% claim — governed by verification-before-completion)

Do NOT claim 100% until ALL of these are run fresh and read:

```powershell
cd D:\Tutator\gallium-10\apps\web
pnpm typecheck          # exit 0
pnpm lint               # 0 errors
pnpm test               # all green (≥951)
pnpm test:e2e -- reports.spec.ts   # all green, incl. public-access + generate + verify
```

Then re-run the original audit's checklist (the 27-section table in `REPORTS_MODULE_AUDIT.md §2`) and confirm each row is now ✅. Only when the table is fully green is the module "100% del brief cumplido."

---

## Self-review (done by the planner against the audit spec)

**Spec coverage:** Every P0 (1–7), P1 (1–9), and P2 bullet in `REPORTS_MODULE_AUDIT.md` maps to a task: P0→A-1..A-7, P1→B-1..B-9, P2→C-1..C-13. Phase 0 adds the missing Playwright suite (audit §1.3) and the typecheck/lint gates (audit §1.1/1.2). The stale legacy spec removal (audit §1.3) is Task 0.2.

**Placeholder scan:** Contract test code is concrete for the highest-risk tasks (A-1, A-3, A-5, B-1, B-9). For tasks whose exact final code depends on unread current file content, the step gives the precise transformation + the failing test that defines done — the executing subagent must `Read` first (stated in "How to execute"). The two `it.todo`/`it.each` stubs (A-3 step 2) are explicitly flagged to be made concrete after reading the route signature — not silent placeholders.

**Type consistency:** New names used consistently — `executePrismaQuery(config, params, ctx)`, `FormulaResult{value,error?}`, `canvasToHtml(canvas, data)`, `validateDatasourceUrl(url)`, `verifyDocumentByHash(hash)`, `requireSchedule/Broadcast/Public/Pki/ApiKey/DatasourceAdmin`, `verify:reports` script.

---

## Execution handoff

**Plan saved to `docs/superpowers/plans/2026-06-01-reports-module-remediation.md`. Two execution options:**

**1. Subagent-Driven (recommended)** — I dispatch a fresh subagent per task (Phase 0 → A → B → C, in order), review between tasks with two-stage code review, and keep `pnpm verify:reports` green as the gate. Fast iteration, isolated context per task.

**2. Inline Execution** — I execute tasks in this session via `superpowers:executing-plans`, batching by phase with a checkpoint for your review at each phase boundary.

**Which approach do you want?** (And: should Phase A run in an isolated git worktree via `superpowers:using-git-worktrees`, since it touches security-critical paths?)
