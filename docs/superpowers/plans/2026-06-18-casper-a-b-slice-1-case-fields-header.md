# Casper A+B · Slice 1 — Case fields + detail header Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development or superpowers:executing-plans. Steps use checkbox (`- [ ]`) syntax.

**Goal:** Surface the four case fields (`caseType`, `caseCode`, `assignedWorkerId`, `referralDate`) in the beneficiary create/edit form, summary, and list; move case-lifecycle actions (Close/Reopen/Archive with close-preconditions) into the detail header.

**Architecture:** The beneficiary form is Form-Engine-driven (`BeneficiaryFormEngine.tsx` + static `BENEFICIARY_FORM_FIELDS`), mapping form values 1:1 to `BeneficiaryCreate/UpdateInput`. We extend that chain (form schema → onSubmit → client API types → server Zod → service interface → repo select/passthrough). `assignedWorkerId` renders as a catalog-style select whose options are injected at runtime (like `OFFICE`) from a new office-scoped staff endpoint. `caseCode` is read-only (generated in Slice 0). The header gains lifecycle buttons that call the existing `caseAction`/`getClosePreconditions` APIs; the duplicate block is removed from `EnrollmentsTab`.

**Tech Stack:** Next.js 15 App Router, Prisma, Zod, Vitest, next-intl, Ga10 Form Engine. Commands from repo root: `pnpm --filter @ga10/web ...`; DB scripts need `dotenv -e ../../.env --` from `apps/web`. Login for Playwright: `superadmin@ga10.com` / `sample`, app on `:3650`.

**Spec:** `docs/superpowers/specs/2026-06-18-casper-ux-gestion-casos-design.md`. **Builds on Slice 0** (schema columns + `CASE_TYPE` catalog already exist).

**Catalog code:** the case-type catalog code is `CASE_TYPE` (UPPER_SNAKE — Slice 0 convention).

---

### Task 1: Backend — thread case fields through create/update (TDD)

**Files:**
- Modify: `apps/web/src/server/http/schemas/beneficiary.ts` (baseFields)
- Modify: `apps/web/src/server/services/beneficiary.service.ts` (BeneficiaryCreateInput/UpdateInput + the create/update mapping to repo)
- Modify: `apps/web/src/server/repositories/beneficiary.repository.ts` (DEFAULT_SELECT, BeneficiaryRow type, create/update field passthrough)
- Modify: `apps/web/src/lib/api/beneficiary.ts` (BeneficiaryCreateInput/UpdateInput + BeneficiaryRow types)
- Test: `apps/web/src/server/services/beneficiary.case-fields.test.ts`

- [ ] **Step 1: Extend the server Zod baseFields**

In `apps/web/src/server/http/schemas/beneficiary.ts`, add to the `baseFields` object (alongside `genderCt` etc.):

```typescript
    caseType: z.string().max(50).optional(),
    assignedWorkerId: z.string().max(50).optional().nullable(),
    referralDate: optionalDate,
```

(`optionalDate` is already imported/used by `birthDate` in this file — reuse it.)

- [ ] **Step 2: Extend service interfaces + mapping**

In `apps/web/src/server/services/beneficiary.service.ts`, add to BOTH `BeneficiaryCreateInput` and `BeneficiaryUpdateInput` interfaces:

```typescript
  caseType?: string;
  assignedWorkerId?: string | null;
  referralDate?: string;
```

In `createBeneficiaryService`, inside the `createBeneficiary(tx, { ... })` call, add the three fields (mirror how `genderCt` is passed): `caseType: input.caseType, assignedWorkerId: input.assignedWorkerId ?? null, referralDate: input.referralDate ? new Date(input.referralDate) : null`. In `updateBeneficiaryService`, add the same to the `updateBeneficiary(...)` data (only when defined — match the existing update pattern for optional fields; for `referralDate` map string→Date when present).

- [ ] **Step 3: Extend repository select + row type + passthrough**

In `apps/web/src/server/repositories/beneficiary.repository.ts`:
- Add to `DEFAULT_SELECT`: `caseCode: true, caseType: true, assignedWorkerId: true, referralDate: true,`.
- Add the same four fields to the `BeneficiaryRow` exported type (caseCode/caseType/assignedWorkerId as `string | null`, referralDate as `Date | null`).
- In the `createBeneficiary` data param type + Prisma `data` build, add `caseType`, `assignedWorkerId`, `referralDate`, `caseCode` (caseCode already added in Slice 0 — verify). Use the same conditional-spread style as neighbouring optional fields.
- In `updateBeneficiary` data type + build, add `caseType`, `assignedWorkerId`, `referralDate` with the same conditional-spread style.

- [ ] **Step 4: Extend client API types**

In `apps/web/src/lib/api/beneficiary.ts`, add `caseType?: string; assignedWorkerId?: string | null; referralDate?: string;` to `BeneficiaryCreateInput` and `BeneficiaryUpdateInput`, and add `caseCode?: string | null; caseType?: string | null; assignedWorkerId?: string | null; referralDate?: string | null;` to the `BeneficiaryRow` type.

- [ ] **Step 5: Write the failing test**

Create `apps/web/src/server/services/beneficiary.case-fields.test.ts`. Open the existing `case-code.test.ts` / any `beneficiary*.test.ts` to copy the mock-prisma + `$transaction` setup, then:

```typescript
import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as repo from '../repositories/beneficiary.repository';
import { createBeneficiaryService } from './beneficiary.service';

vi.mock('../repositories/beneficiary.repository');
vi.mock('./case-code', () => ({ allocateCaseCode: vi.fn().mockResolvedValue('FOC-X-0001') }));
vi.mock('./beneficiary-access', () => ({ assertBeneficiaryAccess: vi.fn().mockResolvedValue(undefined) }));

function makeCtx() {
  return {
    user: { id: 'u1' },
    prisma: {
      $transaction: async (fn: any) => fn(txClient),
      beneficiary: { findFirst: vi.fn().mockResolvedValue(null) },
      user: { findFirst: vi.fn().mockResolvedValue(null) },
    },
    logger: { info: vi.fn() },
  } as any;
}
const txClient = {};

describe('createBeneficiaryService — case fields', () => {
  beforeEach(() => vi.clearAllMocks());
  it('passes caseType/assignedWorkerId/referralDate to the repository create', async () => {
    vi.mocked(repo.createBeneficiary).mockResolvedValue({ id: 'b1' } as any);
    await createBeneficiaryService(makeCtx(), {
      firstName: 'A', lastName: 'B', email: 'a@b.com', username: 'ab', password: 'CasperTest123!',
      caseType: 'foster_care', assignedWorkerId: 'wkr1', referralDate: '2026-01-15',
    } as any);
    expect(repo.createBeneficiary).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ caseType: 'foster_care', assignedWorkerId: 'wkr1' }),
    );
    const arg = vi.mocked(repo.createBeneficiary).mock.calls[0][1] as any;
    expect(arg.referralDate).toBeInstanceOf(Date);
  });
}); 
```

IMPORTANT: the mock of `createBeneficiaryService`'s collaborators (email/username uniqueness checks, logger, queue) must match the REAL service — read it first and stub whatever it calls (e.g. `checkEmailExists`, `embedBeneficiaryQueue`) so the test runs in isolation. Adapt the mock accordingly.

- [ ] **Step 6: Run test (fail → implement → pass) + typecheck**

`pnpm --filter @ga10/web exec vitest run src/server/services/beneficiary.case-fields.test.ts` (FAIL first, then PASS after Steps 1-4). Then `pnpm --filter @ga10/web typecheck` (0 errors).

- [ ] **Step 7: Commit**

```bash
git add apps/web/src/server/http/schemas/beneficiary.ts apps/web/src/server/services/beneficiary.service.ts apps/web/src/server/services/beneficiary.case-fields.test.ts apps/web/src/server/repositories/beneficiary.repository.ts apps/web/src/lib/api/beneficiary.ts
git commit -m "feat(casper): thread caseType/assignedWorkerId/referralDate through beneficiary create/update + expose caseCode"
```

---

### Task 2: Backend — assignable-workers-by-office endpoint (TDD)

**Files:**
- Read first: `apps/web/prisma/schema.prisma` (`user`, `user_office` or `user.officeId` — determine how a user links to an office), `apps/web/src/server/auth/acl.ts`, an existing simple GET route for the handler pattern.
- Create: `apps/web/src/server/services/assignable-workers.service.ts`
- Create: `apps/web/src/app/api/staff/assignable/route.ts`
- Create: `apps/web/src/lib/api/staff.ts`
- Test: `apps/web/src/server/services/assignable-workers.test.ts`

- [ ] **Step 1: Determine the user↔office link**

Read the `user` model and any `user_office` join. Note whether users belong to an office via `user.officeId`, a `user_office` join table, or a JWT `offices` claim. The service below assumes a `user_office` join OR `user.officeId`; ADAPT the query to the real schema and report which you used.

- [ ] **Step 2: Write the service**

Create `apps/web/src/server/services/assignable-workers.service.ts`:

```typescript
import type { RequestContext } from '../http/context';
import { enforce } from '../auth/acl';
import { ForbiddenError } from '../http/errors';

export interface AssignableWorker { id: string; name: string }

/** Active staff users in a given office — candidates for assignedWorker. */
export async function listAssignableWorkersService(
  ctx: RequestContext,
  officeId: string,
): Promise<AssignableWorker[]> {
  // Any staff member who can write beneficiaries may pick a worker.
  if (!enforce(ctx.roles ?? [], 'beneficiary:*', 'write')) throw new ForbiddenError('forbidden');
  const users = await ctx.prisma.user.findMany({
    where: {
      softDelete: false,
      status: 'active',
      // ADAPT to real link: either { officeId } OR { userOffice: { some: { officeId } } }
      userOffice: { some: { officeId } },
    },
    select: { id: true, firstName: true, lastName: true, username: true },
    orderBy: [{ firstName: 'asc' }, { lastName: 'asc' }],
  });
  return users.map((u) => ({
    id: u.id,
    name: [u.firstName, u.lastName].filter(Boolean).join(' ') || u.username || u.id,
  }));
}
```

Adapt: the exact `enforce` signature + `ctx.roles` field name must match `acl.ts` and `RequestContext`; the `where` user↔office link must match the schema from Step 1; `status`/`softDelete` field names must match the `user` model. If `enforce` is unavailable in this shape, use whatever the codebase's standard "is this staffer allowed to manage beneficiaries" check is.

- [ ] **Step 3: Write the failing test**

Create `apps/web/src/server/services/assignable-workers.test.ts` — assert it enforces the permission and maps name. Copy a mock-prisma pattern from a sibling service test:

```typescript
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { listAssignableWorkersService } from './assignable-workers.service';
import { enforce } from '../auth/acl';

vi.mock('../auth/acl', () => ({ enforce: vi.fn() }));

function ctxWith(allowed: boolean, rows: any[]) {
  vi.mocked(enforce).mockReturnValue(allowed);
  return { roles: ['editor'], prisma: { user: { findMany: vi.fn().mockResolvedValue(rows) } } } as any;
}

describe('listAssignableWorkersService', () => {
  beforeEach(() => vi.clearAllMocks());
  it('throws when caller lacks beneficiary write', async () => {
    await expect(listAssignableWorkersService(ctxWith(false, []), 'off1')).rejects.toThrow();
  });
  it('maps firstName+lastName to name', async () => {
    const out = await listAssignableWorkersService(
      ctxWith(true, [{ id: 'w1', firstName: 'Ana', lastName: 'Diaz', username: 'adiaz' }]),
      'off1',
    );
    expect(out).toEqual([{ id: 'w1', name: 'Ana Diaz' }]);
  });
});
```

- [ ] **Step 4: Run test fail → implement → pass.**
`pnpm --filter @ga10/web exec vitest run src/server/services/assignable-workers.test.ts`.

- [ ] **Step 5: Add the route**

Create `apps/web/src/app/api/staff/assignable/route.ts`. Mirror an existing GET route's auth wrapper exactly (`withAuth`). Read `officeId` from `req.nextUrl.searchParams`; 400 if missing; call `listAssignableWorkersService(ctx, officeId)`; return `json(rows)`.

- [ ] **Step 6: Add client helper**

Create `apps/web/src/lib/api/staff.ts`:

```typescript
import { api } from './client'; // adapt import to the project's api helper

export interface AssignableWorker { id: string; name: string }
export const listAssignableWorkers = (officeId: string) =>
  api<AssignableWorker[]>('GET', `/api/staff/assignable?officeId=${encodeURIComponent(officeId)}`);
```

Adapt the `api()` import/signature to match `lib/api/beneficiary.ts`.

- [ ] **Step 7: typecheck + commit**

`pnpm --filter @ga10/web typecheck` (0). Commit:
```bash
git add apps/web/src/server/services/assignable-workers.service.ts apps/web/src/server/services/assignable-workers.test.ts apps/web/src/app/api/staff apps/web/src/lib/api/staff.ts
git commit -m "feat(casper): office-scoped assignable-workers endpoint for assignedWorker picker"
```

---

### Task 3: Frontend — case fields in the beneficiary form

**Files:**
- Modify: `apps/web/src/components/beneficiaries/beneficiary-form-schema.ts`
- Modify: `apps/web/src/components/beneficiaries/useBeneficiaryCatalogs.ts`
- Modify: `apps/web/src/components/beneficiaries/BeneficiaryFormEngine.tsx`

- [ ] **Step 1: Add `CASE_TYPE` to the loaded catalogs**

In `useBeneficiaryCatalogs.ts`, add `'CASE_TYPE'` to `BENEFICIARY_CATALOG_CODES`.

- [ ] **Step 2: Add the fields to the form schema**

In `beneficiary-form-schema.ts`, add to the `__assignment` section (near `officeId`):

```typescript
  { name: 'caseType', type: 'select', label: 'Case type', catalog: { catalog: 'CASE_TYPE' } },
  { name: 'assignedWorkerId', type: 'select', label: 'Assigned worker', catalog: { catalog: 'ASSIGNED_WORKER' } },
  { name: 'referralDate', type: 'date', label: 'Referral date' },
  { name: 'caseCode', type: 'text', label: 'Case code', disabled: true },
```

Match the exact field-object shape used by sibling fields (check whether the date field type is `'date'` as `birthDate` uses, and how `disabled`/read-only is expressed — copy `birthDate`'s type and an existing disabled/read-only field if one exists; if there's no `disabled` support, render caseCode via a read-only text field variant the engine supports, else omit caseCode from the form and instead show it in the header/summary only — report which).

- [ ] **Step 3: Inject ASSIGNED_WORKER options + map values**

In `BeneficiaryFormEngine.tsx`:
- Add a query for assignable workers keyed on the currently-selected `officeId` (the form already tracks office; reuse the same office source the OFFICE injection uses). Use the project's data-fetching hook (React Query `useQuery`, matching `officesQuery`). Call `listAssignableWorkers(officeId)` from `@/lib/api/staff`; skip/empty when no office selected.
- In the `catalogs` useMemo, inject `ASSIGNED_WORKER: workers.map(w => ({ value: w.id, label: w.name }))` alongside the existing `OFFICE` injection.
- In `onSubmit`'s mapped `base` object, add `caseType: strOrUndef(values.caseType)`, `assignedWorkerId: strOrUndef(values.assignedWorkerId) ?? null`, `referralDate: strOrUndef(values.referralDate)`. Do NOT map `caseCode` (read-only).
- In edit-mode `initialValues`, add `caseType: r.caseType ?? ''`, `assignedWorkerId: r.assignedWorkerId ?? ''`, `referralDate: r.referralDate ? <format to the date input's expected string> : ''`, `caseCode: r.caseCode ?? ''`. Match how `birthDate` is formatted for the date input.

- [ ] **Step 4: Verify in the running app (Playwright or manual)**

Build is dev-served on :3650. Open `/beneficiaries/new`, confirm the four fields render, the Assigned worker dropdown lists office staff after picking an office, and Case code is read-only/empty on create. (No commit-time automated test for pure form rendering; covered by the Task 6 walkthrough.)

- [ ] **Step 5: typecheck + commit**

`pnpm --filter @ga10/web typecheck` (0). Commit:
```bash
git add apps/web/src/components/beneficiaries/
git commit -m "feat(casper): caseType/assignedWorker/referralDate/caseCode in beneficiary form"
```

---

### Task 4: Frontend — list columns (caseCode, caseType)

**Files:**
- Modify: `apps/web/src/app/(dashboard)/beneficiaries/_browser-schema.tsx`
- Modify: `apps/web/src/components/beneficiaries/useBeneficiaryCatalogs.ts` (if the browser schema's catalog source needs CASE_TYPE — it likely reuses the same `BeneficiaryCatalogs`; confirm)
- Modify: `apps/web/src/server/repositories/beneficiary.repository.ts` (`BENEFICIARY_SORT_FIELDS` / `BENEFICIARY_FILTER_FIELDS` — add caseCode/caseType if filtering/sorting wanted)

- [ ] **Step 1: Add columns**

In `_browser-schema.tsx` `buildBeneficiaryColumns`, add after the `username` column:

```typescript
    textCol<BeneficiaryRow>('caseCode', 'Case code'),
    catalogCol<BeneficiaryRow>('caseType', 'Case type', {
      options: cat.options.CASE_TYPE ?? [],
      labelOf: (v) => cat.labelOf('CASE_TYPE', v as string | null),
    }),
```

(The `cat` catalogs object must include CASE_TYPE — Task 3 Step 1 already adds it to the shared codes; confirm the browser uses the same `useBeneficiaryCatalogs`.)

- [ ] **Step 2: (optional) sort/filter**

In `beneficiary.repository.ts`, add to `BENEFICIARY_SORT_FIELDS` and `BENEFICIARY_FILTER_FIELDS`: `caseCode: { type: 'text' }` and `caseType: { type: 'select' }` (match the existing entry shape). The list `DEFAULT_SELECT` already includes these (Task 1).

- [ ] **Step 3: Verify + typecheck + commit**

Open `/beneficiaries`, confirm Case code + Case type columns show (caseCode populated from backfill, caseType empty until set). `pnpm --filter @ga10/web typecheck` (0).
```bash
git add apps/web/src/app/\(dashboard\)/beneficiaries/_browser-schema.tsx apps/web/src/server/repositories/beneficiary.repository.ts
git commit -m "feat(casper): caseCode + caseType columns on beneficiary list"
```

---

### Task 5: Frontend — case lifecycle in the detail header

**Files:**
- Modify: `apps/web/src/app/(dashboard)/beneficiaries/[id]/BeneficiaryDetailHeader.tsx`
- Modify: `apps/web/src/app/(dashboard)/beneficiaries/[id]/tabs/EnrollmentsTab.tsx` (remove the duplicated lifecycle block)
- Modify: `apps/web/src/app/(dashboard)/beneficiaries/[id]/page.tsx` (if it must pass `canWrite`/case state to the header — confirm props)

- [ ] **Step 1: Add lifecycle actions to the header**

In `BeneficiaryDetailHeader.tsx`, in the actions area (next to Edit), add — when `canWrite` and not soft-deleted — buttons driven by `caseStatus`:
- If `caseStatus !== 'closed'` and `caseStatus !== 'archived'`: a **Close case** button, disabled unless preconditions allow, with a tooltip/inline note listing blockers (active enrollments / missing required docs) from `getClosePreconditions`.
- If `caseStatus === 'closed'`: a **Reopen** button.
- An **Archive** button (when not archived); **Unarchive** when archived.
Fetch preconditions with `getClosePreconditions(b.id)` (from `@/lib/api/beneficiary-case`) in a `useEffect`/query; call `caseAction(b.id, 'close'|'reopen'|'archive'|'unarchive', reason?)` on click, then refresh the page data (call the parent's refresh or `router.refresh()`). Use the existing PrimeReact `Button` + the `--color-*` tokens already in this file. Add i18n keys under the beneficiary header namespace (reuse the `lifecycle.*` keys already used by EnrollmentsTab if they live in a shared namespace; otherwise add new keys to en + es via the add-translation-key pattern).

- [ ] **Step 2: Remove the duplicate from EnrollmentsTab**

In `EnrollmentsTab.tsx`, delete the "Case status" lifecycle block (the close/reopen/archive buttons + the `closeBlocked` message + the now-unused `pre`/`getClosePreconditions` wiring IF it's only used for that block). Keep the enrollment list + (raw) enroll control untouched (Slice 2 reworks the enroll UI). Ensure no unused imports remain.

- [ ] **Step 3: Verify + typecheck + commit**

Open a beneficiary detail; confirm Close/Reopen/Archive appear in the header, Close is blocked (with reason) when there's an active enrollment, and Archive works. `pnpm --filter @ga10/web typecheck` (0).
```bash
git add "apps/web/src/app/(dashboard)/beneficiaries/[id]/BeneficiaryDetailHeader.tsx" "apps/web/src/app/(dashboard)/beneficiaries/[id]/tabs/EnrollmentsTab.tsx" "apps/web/src/app/(dashboard)/beneficiaries/[id]/page.tsx"
git commit -m "feat(casper): case lifecycle (close/reopen/archive + preconditions) in detail header"
```

---

### Task 6: Slice 1 verification gate (Playwright walkthrough)

**Files:** none (verification only)

- [ ] **Step 1: typecheck + unit tests**

`pnpm --filter @ga10/web typecheck` (0). `pnpm --filter @ga10/web exec vitest run src/server/services/beneficiary.case-fields.test.ts src/server/services/assignable-workers.test.ts` (all pass).

- [ ] **Step 2: Playwright end-to-end (dev server on :3650, login superadmin@ga10.com / sample)**

Drive the running app:
1. `/beneficiaries/new` → fill required fields + pick an office → confirm **Assigned worker** dropdown populates with that office's staff → pick a worker, pick a **Case type**, set a **Referral date** → Create.
2. Search the new beneficiary → open detail → confirm Summary shows case type / assigned worker / referral date, and the header shows a generated **Case code** (or the list shows it).
3. In the list, confirm **Case code** + **Case type** columns render.
4. On the detail header: enroll the beneficiary in a center (existing raw control), then click **Close case** → confirm it is blocked with a reason (active enrollment); close the enrollment → **Close case** succeeds; **Archive** works.
Capture screenshots for the report.

- [ ] **Step 3: Clean up** any test beneficiary created (soft delete via the row action) so seed data stays clean.

---

## Self-review notes
- Spec coverage (Slice 1 portion): case fields in form (T3), list (T4), summary (auto via form-engine read-only render — verify in T6), header lifecycle (T5), backend threading (T1) + worker picker data (T2). Verification (T6).
- Open risks: (a) the Form Engine may not support a `disabled` read-only field — if so, caseCode is shown in header/summary only (T3 Step 2 notes the fallback). (b) user↔office link shape is schema-dependent (T2 Step 1 resolves it). (c) i18n keys for header lifecycle may already exist in a shared namespace (T5 Step 1 reuses or adds).
- Deferred: the "Add Center" header button ships with Slice 2 (its modal lives there). `assignedWorker` shown as a name in the read-only Summary depends on ASSIGNED_WORKER options being loaded in the summary context — if not trivially available, acceptable to show the worker on the header instead (note in T6).
