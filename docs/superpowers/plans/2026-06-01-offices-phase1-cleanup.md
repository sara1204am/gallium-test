# Offices Refactor — Phase 1 (Cleanup) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Remove dead/legacy surface area from the offices module — delete the `office_ai_settings` feature, drop the offices list/DataBrowser view, make `office` audit writes synchronous, and stop referencing `office.objectField` — leaving the app building and tests green, with NO database migration yet.

**Architecture:** Code-only changes plus `schema.prisma` edits that are captured by `prisma generate` only. ALL `prisma migrate` / `db:reset` / `db:seed` runs are deferred to Phase 2 behind an explicit confirmation gate. The `office_ai_settings` Postgres table and the `office.object_field` column remain in the DB until the Phase 2 migration; nothing queries them after this phase, so dev runtime is unaffected.

**Tech Stack:** Next.js 15, React 19, PrimeReact, Prisma, Vitest, BullMQ, next-intl, knip.

Reference spec: `docs/superpowers/specs/2026-06-01-offices-refactor-design.md` (§5 office_ai_settings removal, §6 audit sync, §12 phase plan). Decisions: keep `/admin/offices`; keep `updatedAt` as Float.

---

## File Structure (what this phase touches)

**Delete:**
- `apps/web/src/server/repositories/office-ai-settings.repository.ts`
- `apps/web/src/server/http/schemas/ai-settings.ts`
- `apps/web/src/app/api/admin/ai-settings/route.ts`
- `apps/web/src/app/api/admin/ai-settings/events/route.ts` (then the empty `ai-settings/` dir)
- `apps/web/src/app/(dashboard)/admin/settings/ai/page.tsx`
- `apps/web/src/app/(dashboard)/admin/settings/ai/ai-settings-client.tsx` (then the empty `settings/ai/` dir)
- `apps/web/src/app/(dashboard)/admin/offices/office-list-client.tsx`
- `apps/web/src/app/(dashboard)/admin/offices/_browser-schema.tsx`

**Modify:**
- `apps/web/prisma/schema.prisma` — drop `office_ai_settings` model + `ai_capability.overrides` relation; drop `objectField` from the `office` model only (line ~113).
- `apps/web/src/server/prisma-audit.ts` — office writes go to `entity_audit_log` synchronously.
- `apps/web/src/server/prisma-audit.test.ts` — NEW unit test (created in Task 3).
- `apps/web/src/app/(dashboard)/admin/page.tsx` — remove the `/admin/ai-settings` nav entry (line 36).
- `apps/web/src/app/(dashboard)/admin/offices/office-page-client.tsx` — render the tree only (remove the tree/list toggle).
- `apps/web/src/server/repositories/office.repository.ts` — remove `objectField` from `DEFAULT_SELECT` and `OfficeRow`.
- `apps/web/src/lib/api/office.ts` — remove `objectField` from the client `OfficeRow`.
- `apps/worker/src/reports/reportable-schema.ts` — remove the office `objectField` field entry (line 44).
- `apps/web/messages/{en,de,fr,es,it,pt,ar}.json` — remove `adminPages.settings.ai` and `adminPages.index.sections.aiSettings`.
- `docs/project-intelligence/business-domain.md`, `business-tech-bridge.md` — drop `office_ai_settings` mentions.

**Verification commands (used throughout):**
- `pnpm --filter @ga10/web exec prisma generate` — regenerate client after schema edits.
- `pnpm --filter @ga10/web typecheck`
- `pnpm --filter @ga10/web test -- <file>` (Vitest)
- `pnpm knip:check`
- `pnpm --filter @ga10/web lint`

---

## Task 1: Delete the `office_ai_settings` application code (routes, repo, schema-zod, admin UI)

**Files:**
- Delete: `apps/web/src/server/repositories/office-ai-settings.repository.ts`
- Delete: `apps/web/src/server/http/schemas/ai-settings.ts`
- Delete: `apps/web/src/app/api/admin/ai-settings/route.ts`
- Delete: `apps/web/src/app/api/admin/ai-settings/events/route.ts`
- Delete: `apps/web/src/app/(dashboard)/admin/settings/ai/page.tsx`
- Delete: `apps/web/src/app/(dashboard)/admin/settings/ai/ai-settings-client.tsx`

- [ ] **Step 1: Confirm the exact files exist and capture any other referencers**

Run:
```bash
cd /home/abel/tutator-dev/gallium/gallium-10
ls apps/web/src/server/repositories/office-ai-settings.repository.ts \
   apps/web/src/server/http/schemas/ai-settings.ts \
   apps/web/src/app/api/admin/ai-settings/route.ts \
   apps/web/src/app/api/admin/ai-settings/events/route.ts \
   apps/web/src/app/\(dashboard\)/admin/settings/ai/page.tsx \
   apps/web/src/app/\(dashboard\)/admin/settings/ai/ai-settings-client.tsx
grep -rn "office-ai-settings\|office_ai_settings\|officeAiSettings\|listAiSettings\|upsertAiSetting\|deleteAiSetting\|ai-settings" apps/web/src apps/worker/src packages --include=*.ts --include=*.tsx | grep -v "node_modules"
```
Expected: the six files listed; grep matches limited to the files being deleted/edited in this plan (the AI settings route, repo, schema, admin UI, admin nav). Note any unexpected referencer for Step 3.

- [ ] **Step 2: Delete the six files and remove the now-empty directories**

Run:
```bash
cd /home/abel/tutator-dev/gallium/gallium-10
git rm apps/web/src/server/repositories/office-ai-settings.repository.ts \
       apps/web/src/server/http/schemas/ai-settings.ts \
       apps/web/src/app/api/admin/ai-settings/route.ts \
       apps/web/src/app/api/admin/ai-settings/events/route.ts \
       "apps/web/src/app/(dashboard)/admin/settings/ai/page.tsx" \
       "apps/web/src/app/(dashboard)/admin/settings/ai/ai-settings-client.tsx"
rmdir apps/web/src/app/api/admin/ai-settings 2>/dev/null || true
rmdir "apps/web/src/app/(dashboard)/admin/settings/ai" 2>/dev/null || true
```
Expected: files staged for deletion; empty dirs removed (if `settings/` becomes empty, leave it — other settings pages may exist; `rmdir` only removes if empty).

- [ ] **Step 3: Remove the admin nav entry for AI settings**

In `apps/web/src/app/(dashboard)/admin/page.tsx`, delete this line (line ~36):
```tsx
    { href: '/admin/ai-settings', icon: 'pi pi-sliders-h', label: t('index.sections.aiSettings.label'), description: t('index.sections.aiSettings.description') },
```

- [ ] **Step 4: Verify no remaining references compile-break**

Run:
```bash
cd /home/abel/tutator-dev/gallium/gallium-10
grep -rn "office-ai-settings\|listAiSettings\|upsertAiSetting\|deleteAiSetting\|/admin/ai-settings\|admin/settings/ai" apps/web/src apps/worker/src packages --include=*.ts --include=*.tsx | grep -v node_modules
```
Expected: no matches (empty output). If any remain, resolve them before continuing.

- [ ] **Step 5: Commit**

```bash
cd /home/abel/tutator-dev/gallium/gallium-10
git add -A
git commit -m "refactor(offices): remove office_ai_settings routes, repo, schema and admin UI"
```

---

## Task 2: Drop `office_ai_settings` model and `office.objectField` from the Prisma schema (generate only, no migrate)

**Files:**
- Modify: `apps/web/prisma/schema.prisma`

- [ ] **Step 1: Remove the `overrides` relation from `ai_capability`**

In `apps/web/prisma/schema.prisma`, in `model ai_capability { ... }` (starts line ~833), delete the relation line (~840):
```prisma
  overrides office_ai_settings[]
```

- [ ] **Step 2: Remove the entire `office_ai_settings` model**

Delete the whole block (starts line ~847):
```prisma
model office_ai_settings {
  id        String   @id @default(uuid()) @db.VarChar(50)
  officeId  String?  @map("office_id") @db.VarChar(50)
  capKey    String   @map("cap_key") @db.VarChar(64)
  enabled   Boolean
  updatedBy String   @map("updated_by") @db.VarChar(50)
  updatedAt DateTime @default(now()) @map("updated_at") @db.Timestamp(0)

  capability ai_capability @relation(fields: [capKey], references: [key], onDelete: Cascade)

  @@unique([officeId, capKey])
  @@index([capKey])
}
```

- [ ] **Step 3: Remove `objectField` from the `office` model ONLY**

In `model office { ... }` (starts line ~94), delete this line (~113):
```prisma
  objectField        Json?     @map("object_field")
```
Do NOT touch the `objectField` lines in other models (beneficiary line ~43, others ~207/903/1004).

- [ ] **Step 4: Regenerate the Prisma client (no migrate)**

Run:
```bash
cd /home/abel/tutator-dev/gallium/gallium-10
pnpm --filter @ga10/web exec prisma generate
```
Expected: "Generated Prisma Client" success. (The DB still has the table/column — that is intentional; the drop happens in the Phase 2 migration.)

- [ ] **Step 5: Verify schema is valid**

Run:
```bash
cd /home/abel/tutator-dev/gallium/gallium-10
pnpm --filter @ga10/web exec prisma validate
```
Expected: "The schema at prisma/schema.prisma is valid 🚀"

- [ ] **Step 6: Commit**

```bash
cd /home/abel/tutator-dev/gallium/gallium-10
git add apps/web/prisma/schema.prisma
git commit -m "refactor(offices): drop office_ai_settings model and office.objectField from schema (generate only)"
```

---

## Task 3: Make `office` audit writes synchronous

The Prisma audit extension currently enqueues a BullMQ job for every audited write. For `model === 'office'` we instead write `entity_audit_log` synchronously using the base (un-extended) client. `entity_audit_log` is not in `AUDITED_MODELS`, so writing through the base client cannot recurse.

**Files:**
- Modify: `apps/web/src/server/prisma-audit.ts`
- Test: `apps/web/src/server/prisma-audit.test.ts`

- [ ] **Step 1: Write the failing test**

Create `apps/web/src/server/prisma-audit.test.ts`:
```ts
import { describe, it, expect, vi, beforeEach } from 'vitest';

const addMock = vi.fn().mockResolvedValue(undefined);
vi.mock('./queues/entity-audit.queue', () => ({
  entityAuditQueue: { add: addMock },
}));
vi.mock('./logger', () => ({ logger: { warn: vi.fn(), info: vi.fn(), error: vi.fn(), debug: vi.fn() } }));

import { withAuditExtension, auditContext } from './prisma-audit';

// Minimal fake PrismaClient: $extends returns an object whose model operations
// run through the registered $allOperations query hook.
function makeFakeClient(createImpl: (args: unknown) => Promise<unknown>) {
  const auditCreate = vi.fn().mockResolvedValue({ id: 'log-1' });
  const client = {
    entity_audit_log: { create: auditCreate },
    $extends(ext: any) {
      const hook = ext.query.$allModels.$allOperations;
      const proxy = (model: string) => ({
        create: (args: unknown) =>
          hook({ model, operation: 'create', args, query: createImpl }),
      });
      return { office: proxy('office'), user: proxy('user'), entity_audit_log: { create: auditCreate } };
    },
  };
  return { client, auditCreate };
}

describe('prisma-audit: office synchronous audit', () => {
  beforeEach(() => { addMock.mockClear(); });

  it('writes entity_audit_log synchronously for office and does NOT enqueue', async () => {
    const { client, auditCreate } = makeFakeClient(async () => ({ id: 'office-1' }));
    const extended = withAuditExtension(client as never) as any;

    await auditContext.run({ userId: 'user-9' }, async () => {
      await extended.office.create({ data: { code: 'HQ' } });
    });

    expect(auditCreate).toHaveBeenCalledTimes(1);
    expect(auditCreate).toHaveBeenCalledWith({
      data: expect.objectContaining({ model: 'office', entityId: 'office-1', operation: 'create', userId: 'user-9' }),
    });
    expect(addMock).not.toHaveBeenCalled();
  });

  it('still enqueues (BullMQ) for non-office audited models', async () => {
    const { client, auditCreate } = makeFakeClient(async () => ({ id: 'user-1' }));
    const extended = withAuditExtension(client as never) as any;

    await auditContext.run({ userId: 'user-9' }, async () => {
      await extended.user.create({ data: { email: 'a@b.c' } });
    });

    expect(addMock).toHaveBeenCalledTimes(1);
    expect(auditCreate).not.toHaveBeenCalled();
  });
});
```

- [ ] **Step 2: Run the test to verify it fails**

Run:
```bash
cd /home/abel/tutator-dev/gallium/gallium-10
pnpm --filter @ga10/web test -- src/server/prisma-audit.test.ts
```
Expected: FAIL — the first test fails because office currently enqueues (addMock called, auditCreate not).

- [ ] **Step 3: Implement the synchronous office path**

In `apps/web/src/server/prisma-audit.ts`, replace the body of `withAuditExtension` so the audited branch routes office to a synchronous write. Full replacement of the function (keep the imports/helpers above it unchanged):
```ts
export function withAuditExtension(prismaClient: PrismaClient): PrismaClient {
  const extended = prismaClient.$extends({
    query: {
      $allModels: {
        // biome-ignore lint/suspicious/noExplicitAny: $allOperations callback types are generic
        async $allOperations({ model, operation, args, query }: any) {
          const result = await query(args);

          if (!WRITE_OPS.has(operation) || !AUDITED_MODELS.has(model ?? '')) {
            return result;
          }

          const userId = auditContext.getStore()?.userId ?? null;
          const entityId = extractEntityId(args, result) ?? 'batch';
          const auditOp = operation as 'create' | 'update' | 'delete';
          const diffJson = buildDiff(operation, args);

          // office: write the audit log synchronously within the request
          // (DESIGN §6). entity_audit_log is not audited, so no recursion.
          if (model === 'office') {
            try {
              await prismaClient.entity_audit_log.create({
                data: {
                  model,
                  entityId,
                  operation: auditOp,
                  userId,
                  diffJson: diffJson !== null ? (diffJson as Prisma.InputJsonValue) : Prisma.JsonNull,
                },
              });
            } catch (err: unknown) {
              logger.warn({ err }, 'audit-extension: sync office audit write failed');
            }
            return result;
          }

          // all other models: fire-and-forget via BullMQ
          entityAuditQueue
            .add('audit', { model, entityId, operation: auditOp, userId, diffJson })
            .catch((err: unknown) => logger.warn({ err }, 'audit-extension: enqueue failed'));

          return result;
        },
      },
    },
  });
  return extended as unknown as PrismaClient;
}
```
Add the `Prisma` import at the top of the file (next to the existing type import):
```ts
import { Prisma, type PrismaClient } from '@prisma/client';
```
(Replace the existing `import type { PrismaClient } from '@prisma/client';` line.)

- [ ] **Step 4: Run the test to verify it passes**

Run:
```bash
cd /home/abel/tutator-dev/gallium/gallium-10
pnpm --filter @ga10/web test -- src/server/prisma-audit.test.ts
```
Expected: PASS (both tests).

- [ ] **Step 5: Commit**

```bash
cd /home/abel/tutator-dev/gallium/gallium-10
git add apps/web/src/server/prisma-audit.ts apps/web/src/server/prisma-audit.test.ts
git commit -m "refactor(audit): write office entity_audit_log synchronously, keep BullMQ for others"
```

---

## Task 4: Remove the offices list/DataBrowser view (tree becomes the only view)

**Files:**
- Delete: `apps/web/src/app/(dashboard)/admin/offices/office-list-client.tsx`
- Delete: `apps/web/src/app/(dashboard)/admin/offices/_browser-schema.tsx`
- Modify: `apps/web/src/app/(dashboard)/admin/offices/office-page-client.tsx`

- [ ] **Step 1: Simplify `office-page-client.tsx` to render only the tree**

Replace the ENTIRE contents of `apps/web/src/app/(dashboard)/admin/offices/office-page-client.tsx` with:
```tsx
'use client';

import { OfficeTreeClient } from './office-tree-client';

// The list/DataBrowser view was removed in the offices refactor (DESIGN §12 P1).
// The Tree/Map toggle is introduced in Phase 3/4; for now the tree is the only view.
export function OfficePageClient() {
  return <OfficeTreeClient />;
}
```

- [ ] **Step 2: Delete the list view files**

Run:
```bash
cd /home/abel/tutator-dev/gallium/gallium-10
git rm "apps/web/src/app/(dashboard)/admin/offices/office-list-client.tsx" \
       "apps/web/src/app/(dashboard)/admin/offices/_browser-schema.tsx"
```

- [ ] **Step 3: Verify nothing else imports the deleted files**

Run:
```bash
cd /home/abel/tutator-dev/gallium/gallium-10
grep -rn "office-list-client\|_browser-schema\|OfficeListClient\|OFFICE_COLUMNS" apps/web/src --include=*.ts --include=*.tsx | grep -v node_modules
```
Expected: no matches. (The `offices.viewList` i18n key may remain unused; leave it — Phase 5 i18n sync handles cleanup.)

- [ ] **Step 4: Commit**

```bash
cd /home/abel/tutator-dev/gallium/gallium-10
git add -A
git commit -m "refactor(offices): remove list/DataBrowser view; tree is the only view"
```

---

## Task 5: Stop referencing `office.objectField` in code

**Files:**
- Modify: `apps/web/src/server/repositories/office.repository.ts`
- Modify: `apps/web/src/lib/api/office.ts`
- Modify: `apps/worker/src/reports/reportable-schema.ts`

- [ ] **Step 1: Remove `objectField` from the repository select and row type**

In `apps/web/src/server/repositories/office.repository.ts`:
- In `DEFAULT_SELECT` (lines 3-22), delete the line:
```ts
  objectField: true,
```
- In `export type OfficeRow` (lines 24-43), delete the line:
```ts
  objectField: unknown;
```

- [ ] **Step 2: Remove `objectField` from the client API row type**

In `apps/web/src/lib/api/office.ts`, in `export interface OfficeRow` (lines 34-53), delete the line:
```ts
  objectField: unknown;
```

- [ ] **Step 3: Remove the office `objectField` reportable field**

In `apps/worker/src/reports/reportable-schema.ts`, inside the `office` block, delete this line (~44):
```ts
      objectField: { dataType: 'string', label: 'Object Field' },
```

- [ ] **Step 4: Remove `objectField` from any office test fixtures**

Run:
```bash
cd /home/abel/tutator-dev/gallium/gallium-10
grep -rn "objectField" apps/web/src/components/offices apps/web/src/app/\(dashboard\)/admin/offices apps/web/src/server/services/office.service.test.ts --include=*.ts --include=*.tsx
```
For each match in an office test/fixture (e.g. `OfficeForm.test.tsx`), delete the `objectField: ...` property from the mocked office object. Re-run the grep until no office-related matches remain.

- [ ] **Step 5: Typecheck the web app and the worker**

Run:
```bash
cd /home/abel/tutator-dev/gallium/gallium-10
pnpm --filter @ga10/web typecheck
pnpm --filter @ga10/worker typecheck
```
Expected: both pass with no errors. (Prisma client was regenerated in Task 2, so `office.objectField` no longer exists on the type — any leftover reference will surface here.)

- [ ] **Step 6: Commit**

```bash
cd /home/abel/tutator-dev/gallium/gallium-10
git add -A
git commit -m "refactor(offices): stop referencing office.objectField in repo, client and reports"
```

---

## Task 6: Remove `office_ai_settings` i18n keys and doc references

**Files:**
- Modify: `apps/web/messages/{en,de,fr,es,it,pt,ar}.json`
- Modify: `docs/project-intelligence/business-domain.md`, `docs/project-intelligence/business-tech-bridge.md`

- [ ] **Step 1: Locate the i18n keys**

Run:
```bash
cd /home/abel/tutator-dev/gallium/gallium-10
grep -rln "\"aiSettings\"\|\"ai\"" apps/web/messages
grep -n "aiSettings" apps/web/messages/en.json
```
Expected: confirms `adminPages.index.sections.aiSettings` and the `adminPages.settings.ai` block exist in `en.json` (and siblings).

- [ ] **Step 2: Remove the keys from `en.json` first**

In `apps/web/messages/en.json`, delete the `adminPages.index.sections.aiSettings` object and the entire `adminPages.settings.ai` object (the AI Capabilities admin page block: `metaTitle`, `breadcrumb`, `title`, `subtitle`, `loading`, `settingsLoadError`, `saveError`, `resetError`, `monthlySpend`, `approachingLimit`, `budgetExceeded`, `spendLoadError`, `callsAndTokens`, `globallyDisabled`, `reset`, `tiers`, `columns`). Keep the surrounding JSON valid (watch trailing commas).

- [ ] **Step 3: Propagate the deletion to the other 6 locales**

For each of `de, fr, es, it, pt, ar`, remove the same two key blocks from `apps/web/messages/<locale>.json`. Then validate every file parses:
```bash
cd /home/abel/tutator-dev/gallium/gallium-10
for f in en de fr es it pt ar; do node -e "JSON.parse(require('fs').readFileSync('apps/web/messages/$f.json','utf8')); console.log('$f ok')"; done
```
Expected: `en ok` … `ar ok` for all seven.

- [ ] **Step 4: Remove doc references**

In `docs/project-intelligence/business-domain.md` and `docs/project-intelligence/business-tech-bridge.md`, remove sentences/list-entries that describe `office_ai_settings` / per-office AI overrides. Keep `ai_capability` references (it stays).

Run:
```bash
cd /home/abel/tutator-dev/gallium/gallium-10
grep -rn "office_ai_settings" docs/ apps/web apps/worker packages --include=*.md --include=*.ts --include=*.tsx | grep -v node_modules
```
Expected: no matches.

- [ ] **Step 5: Commit**

```bash
cd /home/abel/tutator-dev/gallium/gallium-10
git add -A
git commit -m "chore(offices): remove office_ai_settings i18n keys and doc references"
```

---

## Task 7: Phase 1 gate — full verification

- [ ] **Step 1: Typecheck, lint, knip, unit tests**

Run:
```bash
cd /home/abel/tutator-dev/gallium/gallium-10
pnpm --filter @ga10/web typecheck
pnpm --filter @ga10/worker typecheck
pnpm --filter @ga10/web lint
pnpm knip:check
pnpm --filter @ga10/web test
```
Expected: typecheck/lint pass; `knip:check` shows no NEW unused files/exports introduced by this phase (compare against a pre-phase baseline if needed); Vitest suite green (including the new `prisma-audit.test.ts` and updated office tests).

- [ ] **Step 2: Build the web app to catch route/RSC issues**

Run:
```bash
cd /home/abel/tutator-dev/gallium/gallium-10
pnpm --filter @ga10/web build
```
Expected: build completes. The routes `/admin/ai-settings`, `/admin/settings/ai`, and the offices list view no longer exist; `/admin/offices` renders the tree.

- [ ] **Step 3: Smoke-check the dev server (manual, optional but recommended)**

Run `pnpm dev`, then visit `/admin/offices` (tree renders), `/admin` (no AI Settings card), and confirm `/admin/ai-settings` 404s. Stop the server.

- [ ] **Step 4: Final phase commit (if any uncommitted verification fixups)**

```bash
cd /home/abel/tutator-dev/gallium/gallium-10
git add -A
git commit -m "chore(offices): phase 1 cleanup verification" || echo "nothing to commit"
```

---

## Self-Review notes (author)

- **Spec coverage (§5):** office_ai_settings fully removed — Tasks 1 (code/UI/routes), 2 (schema model), 6 (i18n/docs); table DROP deferred to Phase 2 migration (documented). **(§6):** audit sync — Task 3. **objectField:** Tasks 2 (schema) + 5 (code/reports). List view removal (§12 P1): Task 4. updatedAt: unchanged per the prisma.md rule (no task — correct).
- **Deferred to Phase 2 (by design):** the actual `DROP TABLE office_ai_settings` + FK/indexes and `ALTER TABLE office DROP COLUMN object_field` are part of the single consolidated Phase-2 migration, run behind the explicit confirmation gate. After this phase the schema (Prisma) is ahead of the DB; this is safe because no code queries the dropped model/column.
- **No placeholders:** every edit shows exact code/keys; deletions verified by grep.
- **Type consistency:** `OfficeRow` loses `objectField` in both repository and client API in the same phase (Task 5 steps 1-2); Prisma client regenerated in Task 2 before the Task 5 typecheck.
