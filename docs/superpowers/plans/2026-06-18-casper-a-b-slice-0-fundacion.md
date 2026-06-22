# Casper A+B · Slice 0 — Fundación (schema + catálogos + backfill + wiring) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Land the single Prisma migration + seed catalogs + backfill + service-layer wiring that the rest of A+B (slices 1–4) build on, fully unit-tested.

**Architecture:** Extend the already-migrated Casper backend (`beneficiary`, `center_enrollment`, `activity_event`) with case fields, structured enrollment reasons, richer activity events (multi-specialist junction + delivery mode), and a new `beneficiary_contact` model. Seed new option-set catalogs via the existing `catalog`/`catalog_item` system. No UI in this slice — only schema, seed, backfill, services, and Vitest tests.

**Tech Stack:** Next.js 15 (App Router), Prisma + PostgreSQL, Zod, Vitest. Spanish domain, i18n en/es. Package manager: `pnpm` from repo root; web app filter `@ga10/web`.

**Spec:** `docs/superpowers/specs/2026-06-18-casper-ux-gestion-casos-design.md`

**Conventions (from `.claude/rules/prisma.md`):** snake_case `@map`; ids `uuid` `@db.VarChar(50)`; soft delete `softDelete Boolean @default(false)`; repositories filter `softDelete: false`; one migration per logical change; review generated SQL.

---

### Task 1: Prisma migration — schema deltas

**Files:**
- Modify: `apps/web/prisma/schema.prisma` (models `beneficiary` ~L932, `center_enrollment` ~L3500, `activity_event` ~L3623, `user`)
- Create (generated): `apps/web/prisma/migrations/<timestamp>_casper_ab_slice0/migration.sql`

- [ ] **Step 1: Add case fields to `beneficiary`**

In `model beneficiary`, right after the existing `caseArchivedBy` line, add:

```prisma
  // ── Campos de caso (migración Casper A+B) ──
  caseType         String?   @map("case_type") @db.VarChar(50)
  caseCode         String?   @unique @map("case_code") @db.VarChar(30)
  assignedWorkerId String?   @map("assigned_worker_id") @db.VarChar(50)
  referralDate     DateTime? @map("referral_date") @db.Date
```

In the relations block of `beneficiary` (where `office`, `enrollments`, etc. are declared), add:

```prisma
  assignedWorker  user?            @relation("BeneficiaryAssignedWorker", fields: [assignedWorkerId], references: [id], onDelete: SetNull)
  contacts        beneficiary_contact[]
```

Add an index near the other `@@index` lines of `beneficiary`:

```prisma
  @@index([assignedWorkerId], map: "beneficiary_assigned_worker_idx")
```

- [ ] **Step 2: Add the back-relation on `user`**

In `model user`, add to its relations block (anywhere among the existing relations):

```prisma
  assignedBeneficiaries beneficiary[] @relation("BeneficiaryAssignedWorker")
```

- [ ] **Step 3: Add reason codes to `center_enrollment`**

In `model center_enrollment`, after the `notes` field add:

```prisma
  enrollmentReasonCode String? @map("enrollment_reason_code") @db.VarChar(50)
  closureReasonCode    String? @map("closure_reason_code") @db.VarChar(50)
```

- [ ] **Step 4: Add delivery fields + junction relation to `activity_event`**

In `model activity_event`, after the `notes` field add:

```prisma
  deliveryMode   String? @map("delivery_mode") @db.VarChar(40)
  locationDetail String? @map("location_detail") @db.VarChar(200)
```

In its relations block (after `activity`), add:

```prisma
  specialists activity_event_specialist[]
```

- [ ] **Step 5: Add the two new models**

After `model activity_event { ... }` add:

```prisma
// Multi-especialista por evento (espejo de casper_activity_event_specialist).
// Exactamente un isCreator=true por evento (quien lo registra).
model activity_event_specialist {
  id              String   @id @default(uuid()) @db.VarChar(50)
  createdAt       DateTime @default(now()) @map("created_at") @db.Timestamp(0)
  softDelete      Boolean  @default(false) @map("soft_delete")
  activityEventId String   @map("activity_event_id") @db.VarChar(50)
  userId          String   @map("user_id") @db.VarChar(50)
  isCreator       Boolean  @default(false) @map("is_creator")

  activityEvent activity_event @relation(fields: [activityEventId], references: [id], onDelete: Cascade)
  user          user           @relation(fields: [userId], references: [id], onDelete: Cascade)

  @@unique([activityEventId, userId])
  @@index([userId])
  @@map("activity_event_specialist")
}

// Contactos / familia del beneficiario (espejo de casper_person).
// A lo sumo un primaryContact=true por beneficiario (enforce en servicio).
model beneficiary_contact {
  id             String   @id @default(uuid()) @db.VarChar(50)
  createdAt      DateTime @default(now()) @map("created_at") @db.Timestamp(0)
  updatedAt      DateTime @default(now()) @updatedAt @map("updated_at") @db.Timestamp(0)
  softDelete     Boolean  @default(false) @map("soft_delete")
  beneficiaryId  String   @map("beneficiary_id") @db.VarChar(50)
  firstName      String   @map("first_name") @db.VarChar(100)
  lastName       String   @map("last_name") @db.VarChar(100)
  relationship   String   @db.VarChar(50)
  primaryContact Boolean  @default(false) @map("primary_contact")
  phone          String?  @db.VarChar(50)
  email          String?  @db.VarChar(100)
  notes          String?  @db.Text
  createdBy      String?  @map("created_by") @db.VarChar(50)

  beneficiary beneficiary @relation(fields: [beneficiaryId], references: [id], onDelete: Cascade)

  @@index([beneficiaryId, softDelete])
  @@map("beneficiary_contact")
}
```

Add to `model user` relations block:

```prisma
  activityEventParticipations activity_event_specialist[]
```

- [ ] **Step 6: Create and apply the migration**

Run: `pnpm --filter @ga10/web prisma migrate dev --name casper_ab_slice0`
Expected: migration generated under `apps/web/prisma/migrations/<ts>_casper_ab_slice0/`, applied to the dev DB, Prisma Client regenerated, exit 0.

- [ ] **Step 7: Review the generated SQL**

Run: `git diff --stat apps/web/prisma/migrations/`
Open the new `migration.sql` and confirm: `ALTER TABLE "beneficiary" ADD COLUMN "case_code" ...` with a unique index; `CREATE TABLE "activity_event_specialist"`; `CREATE TABLE "beneficiary_contact"`; the `assigned_worker_id` FK has `ON DELETE SET NULL`. No `DROP` statements.

- [ ] **Step 8: Commit**

```bash
git add apps/web/prisma/schema.prisma apps/web/prisma/migrations/
git commit -m "feat(casper): schema deltas for A+B slice 0 (case fields, enrollment reasons, activity specialists junction, beneficiary_contact)"
```

---

### Task 2: Seed new option-set catalogs

**Files:**
- Modify: `apps/web/prisma/seed-beneficiary.ts` (the `BENEFICIARY_CATALOGS` array consumed by `seedBeneficiaryCatalogs()`)

- [ ] **Step 1: Append the five catalogs**

Find the `BENEFICIARY_CATALOGS` array in `seed-beneficiary.ts` (consumed by the existing `seedBeneficiaryCatalogs()` loop, which upserts `catalog` by `id` and `catalog_item` by `catalogId_code` with `labelTranslations = { en, es }`). Append these entries to the array (match the existing item shape `{ code, en, es }`):

```typescript
  {
    id: 'seed-cat-case-type',
    code: 'case_type',
    name: 'Case type',
    description: 'Tipo de caso del beneficiario',
    items: [
      { code: 'standard_services', en: 'Standard Services', es: 'Servicios estándar' },
      { code: 'foster_care', en: 'Foster Care', es: 'Acogida familiar' },
      { code: 'family_support', en: 'Family Support', es: 'Apoyo familiar' },
      { code: 'adoption', en: 'Adoption', es: 'Adopción' },
      { code: 'residential', en: 'Residential', es: 'Residencial' },
      { code: 'crisis_intervention', en: 'Crisis Intervention', es: 'Intervención en crisis' },
    ],
  },
  {
    id: 'seed-cat-enrollment-reason',
    code: 'enrollment_reason',
    name: 'Enrollment reason',
    description: 'Motivo de inscripción a centro',
    items: [
      { code: 'new_referral', en: 'New referral', es: 'Nueva derivación' },
      { code: 're_enrollment', en: 'Re-enrollment', es: 'Reinscripción' },
      { code: 'transfer', en: 'Transfer', es: 'Traslado' },
      { code: 'other', en: 'Other', es: 'Otro' },
    ],
  },
  {
    id: 'seed-cat-closure-reason',
    code: 'closure_reason',
    name: 'Closure reason',
    description: 'Motivo de cierre de inscripción/caso',
    items: [
      { code: 'goal_achieved', en: 'Goal achieved', es: 'Objetivo cumplido' },
      { code: 'relocated', en: 'Relocated', es: 'Reubicado' },
      { code: 'withdrew', en: 'Withdrew', es: 'Abandonó' },
      { code: 'aged_out', en: 'Aged out', es: 'Superó la edad' },
      { code: 'other', en: 'Other', es: 'Otro' },
    ],
  },
  {
    id: 'seed-cat-contact-relationship',
    code: 'contact_relationship',
    name: 'Contact relationship',
    description: 'Relación del contacto con el beneficiario',
    items: [
      { code: 'mother', en: 'Mother', es: 'Madre' },
      { code: 'father', en: 'Father', es: 'Padre' },
      { code: 'guardian', en: 'Guardian', es: 'Tutor/a' },
      { code: 'grandmother', en: 'Grandmother', es: 'Abuela' },
      { code: 'grandfather', en: 'Grandfather', es: 'Abuelo' },
      { code: 'sibling', en: 'Sibling', es: 'Hermano/a' },
      { code: 'other_relative', en: 'Other relative', es: 'Otro familiar' },
      { code: 'teacher', en: 'Teacher', es: 'Docente' },
      { code: 'doctor', en: 'Doctor', es: 'Médico/a' },
      { code: 'social_worker', en: 'Social worker', es: 'Trabajador/a social' },
      { code: 'other', en: 'Other', es: 'Otro' },
    ],
  },
  {
    id: 'seed-cat-delivery-mode',
    code: 'delivery_mode',
    name: 'Delivery mode',
    description: 'Modalidad de entrega de la actividad',
    items: [
      { code: 'on_site', en: 'On site', es: 'En sede' },
      { code: 'home_visit', en: 'Home visit', es: 'Visita domiciliaria' },
      { code: 'kindergarten', en: 'Kindergarten', es: 'Jardín de infancia' },
      { code: 'school', en: 'School', es: 'Escuela' },
      { code: 'medical', en: 'Medical', es: 'Centro médico' },
      { code: 'phone', en: 'Phone', es: 'Teléfono' },
      { code: 'online', en: 'Online', es: 'En línea' },
    ],
  },
```

- [ ] **Step 2: Run the beneficiary seed and verify**

Run: `pnpm --filter @ga10/web exec tsx prisma/seed.ts` (or the project's seed entry; `seedBeneficiaryCatalogs()` is already called from `seed.ts`).
Expected: console shows `✓ beneficiary catalogs (N)` with N increased by 5; exit 0.

- [ ] **Step 3: Smoke-verify the rows**

Run: `pnpm --filter @ga10/web exec tsx -e "import {PrismaClient} from '@prisma/client'; const p=new PrismaClient(); p.catalog_item.count({where:{catalog:{code:'case_type'}}}).then(n=>{console.log('case_type items',n); process.exit(n===6?0:1)})"`
Expected: `case_type items 6`, exit 0.

- [ ] **Step 4: Commit**

```bash
git add apps/web/prisma/seed-beneficiary.ts
git commit -m "feat(casper): seed case_type / enrollment_reason / closure_reason / contact_relationship / delivery_mode catalogs"
```

---

### Task 3: Backfill `caseCode` + activity-event specialists

**Files:**
- Create: `apps/web/prisma/migrations/backfill/2026-06-18-casper-ab-backfill.ts`

- [ ] **Step 1: Write the backfill script**

Create `apps/web/prisma/migrations/backfill/2026-06-18-casper-ab-backfill.ts`:

```typescript
// One-shot, idempotent backfill for Casper A+B slice 0:
//  1) caseCode for beneficiaries that lack one: FOC-<office.code>-<seq4> per office.
//  2) activity_event.specialistId → activity_event_specialist (isCreator=true).
import { PrismaClient } from '@prisma/client';

const prisma = new PrismaClient();

async function backfillCaseCodes() {
  const offices = await prisma.office.findMany({ select: { id: true, code: true } });
  for (const office of offices) {
    const benes = await prisma.beneficiary.findMany({
      where: { officeId: office.id, caseCode: null, softDelete: false },
      orderBy: { createdAt: 'asc' },
      select: { id: true },
    });
    // Continue numbering after any existing codes for this office.
    const existing = await prisma.beneficiary.count({ where: { officeId: office.id, caseCode: { not: null } } });
    let seq = existing;
    for (const b of benes) {
      seq += 1;
      const code = `FOC-${office.code}-${String(seq).padStart(4, '0')}`;
      await prisma.beneficiary.update({ where: { id: b.id }, data: { caseCode: code, updatedAt: Date.now() } });
    }
    if (benes.length) console.log(`  ✓ ${office.code}: ${benes.length} caseCodes`);
  }
}

async function backfillSpecialists() {
  const events = await prisma.activity_event.findMany({
    where: { specialistId: { not: null }, specialists: { none: {} } },
    select: { id: true, specialistId: true },
  });
  for (const e of events) {
    await prisma.activity_event_specialist.create({
      data: { activityEventId: e.id, userId: e.specialistId!, isCreator: true },
    });
  }
  console.log(`  ✓ activity-event specialists backfilled: ${events.length}`);
}

async function main() {
  await backfillCaseCodes();
  await backfillSpecialists();
}

main()
  .then(() => prisma.$disconnect())
  .catch((e) => {
    console.error(e);
    prisma.$disconnect();
    process.exit(1);
  });
```

- [ ] **Step 2: Run it**

Run: `pnpm --filter @ga10/web exec tsx prisma/migrations/backfill/2026-06-18-casper-ab-backfill.ts`
Expected: prints per-office caseCode counts + specialists count; exit 0.

- [ ] **Step 3: Verify idempotency (re-run is a no-op)**

Run the same command again.
Expected: caseCode lines absent (0 to backfill) and `activity-event specialists backfilled: 0`; exit 0.

- [ ] **Step 4: Commit**

```bash
git add apps/web/prisma/migrations/backfill/2026-06-18-casper-ab-backfill.ts
git commit -m "feat(casper): idempotent backfill for caseCode + activity-event specialists"
```

---

### Task 4: `caseCode` generator util (TDD)

**Files:**
- Create: `apps/web/src/server/services/case-code.ts`
- Test: `apps/web/src/server/services/case-code.test.ts`

- [ ] **Step 1: Write the failing test**

Create `apps/web/src/server/services/case-code.test.ts`:

```typescript
import { describe, it, expect } from 'vitest';
import { formatCaseCode } from './case-code';

describe('formatCaseCode', () => {
  it('zero-pads the sequence to 4 digits with the office code', () => {
    expect(formatCaseCode('SO', 1)).toBe('FOC-SO-0001');
    expect(formatCaseCode('PL', 42)).toBe('FOC-PL-0042');
  });
  it('does not truncate sequences beyond 4 digits', () => {
    expect(formatCaseCode('SO', 12345)).toBe('FOC-SO-12345');
  });
});
```

- [ ] **Step 2: Run it to verify it fails**

Run: `pnpm --filter @ga10/web exec vitest run src/server/services/case-code.test.ts`
Expected: FAIL — cannot find module `./case-code`.

- [ ] **Step 3: Implement the util**

Create `apps/web/src/server/services/case-code.ts`:

```typescript
import type { PrismaClient } from '@prisma/client';

/** FOC-<officeCode>-<seq4> (zero-padded to at least 4 digits). */
export function formatCaseCode(officeCode: string, seq: number): string {
  return `FOC-${officeCode}-${String(seq).padStart(4, '0')}`;
}

/**
 * Allocate the next caseCode for a beneficiary's office. Runs inside the
 * caller's transaction; sequence = count of existing codes in that office + 1.
 * Returns null when the beneficiary has no office (caseCode stays null).
 */
export async function allocateCaseCode(tx: PrismaClient, officeId: string | null): Promise<string | null> {
  if (!officeId) return null;
  const office = await tx.office.findUnique({ where: { id: officeId }, select: { code: true } });
  if (!office) return null;
  const used = await tx.beneficiary.count({ where: { officeId, caseCode: { not: null } } });
  return formatCaseCode(office.code, used + 1);
}
```

- [ ] **Step 4: Run the test to verify it passes**

Run: `pnpm --filter @ga10/web exec vitest run src/server/services/case-code.test.ts`
Expected: PASS (2 tests).

- [ ] **Step 5: Wire into beneficiary creation**

Find the create service (search): `grep -rn "prisma.beneficiary.create" apps/web/src/server`. In that function, resolve the code before the create and set it. Add the import `import { allocateCaseCode } from './case-code';` and, inside the existing creation transaction (wrap in `prisma.$transaction` if not already), set `caseCode: await allocateCaseCode(tx, officeId)` plus pass-through of `caseType`, `assignedWorkerId`, `referralDate` from the validated input. (The Zod input extension lands in Slice 1; for now accept them as optional on the existing create input type.)

- [ ] **Step 6: Run typecheck**

Run: `pnpm --filter @ga10/web typecheck`
Expected: 0 errors.

- [ ] **Step 7: Commit**

```bash
git add apps/web/src/server/services/case-code.ts apps/web/src/server/services/case-code.test.ts
git commit -m "feat(casper): caseCode generator + wire into beneficiary creation"
```

---

### Task 5: Enrollment reason codes wiring (TDD)

**Files:**
- Modify: `apps/web/src/server/http/schemas/case.ts`
- Modify: `apps/web/src/server/services/center-enrollment.service.ts`
- Test: `apps/web/src/server/services/center-enrollment.reason.test.ts`

- [ ] **Step 1: Extend the Zod schemas**

In `apps/web/src/server/http/schemas/case.ts`, add `enrollmentReasonCode` to `enrollmentCreateSchema` and `closureReasonCode` to `enrollmentCloseSchema` + `enrollmentActionSchema`:

```typescript
export const enrollmentCreateSchema = z
  .object({
    centerId: z.string().min(1).max(50),
    enrollmentReasonCode: z.string().max(50).optional().nullable(),
    recommendedBy: z.string().max(255).optional().nullable(),
    notes: z.string().max(20000).optional().nullable(),
  })
  .strict();

export const enrollmentCloseSchema = z
  .object({
    reason: z.string().max(500).optional().nullable(),
    closureReasonCode: z.string().max(50).optional().nullable(),
  })
  .strict();
```

And extend `enrollmentActionSchema` to carry `closureReasonCode`:

```typescript
export const enrollmentActionSchema = z
  .object({
    action: z.enum(['close', 'reenroll', 'update']),
    reason: z.string().max(500).optional().nullable(),
    closureReasonCode: z.string().max(50).optional().nullable(),
    recommendedBy: z.string().max(255).optional().nullable(),
    notes: z.string().max(20000).optional().nullable(),
  })
  .strict();
```

- [ ] **Step 2: Write the failing test**

Create `apps/web/src/server/services/center-enrollment.reason.test.ts`. Mirror the existing enrollment service tests for the prisma mock shape (open the neighbouring `center-enrollment*.test.ts` first to copy the `ctx`/repo mock setup), then assert the reason code is persisted:

```typescript
import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as repo from '../repositories/center-enrollment.repository';
import { enrollService } from './center-enrollment.service';

vi.mock('../repositories/center-enrollment.repository');
vi.mock('./beneficiary-access', () => ({ assertBeneficiaryAccess: vi.fn().mockResolvedValue(undefined) }));

function makeCtx() {
  return {
    user: { id: 'u1' },
    prisma: {
      center: { findFirst: vi.fn().mockResolvedValue({ id: 'c1' }) },
      beneficiary: { findFirst: vi.fn().mockResolvedValue({ officeId: null }) },
    },
  } as any;
}

describe('enrollService — enrollmentReasonCode', () => {
  beforeEach(() => vi.clearAllMocks());
  it('passes enrollmentReasonCode through to repo.create', async () => {
    vi.mocked(repo.findOpen).mockResolvedValue(null as any);
    vi.mocked(repo.create).mockResolvedValue({ id: 'e1' } as any);
    await enrollService(makeCtx(), 'b1', { centerId: 'c1', enrollmentReasonCode: 'new_referral' } as any);
    expect(repo.create).toHaveBeenCalledWith(
      expect.anything(),
      expect.objectContaining({ enrollmentReasonCode: 'new_referral' }),
    );
  });
});
```

- [ ] **Step 3: Run it to verify it fails**

Run: `pnpm --filter @ga10/web exec vitest run src/server/services/center-enrollment.reason.test.ts`
Expected: FAIL — `repo.create` called without `enrollmentReasonCode`.

- [ ] **Step 4: Implement — persist the reason codes**

In `center-enrollment.service.ts`, `enrollService` → add `enrollmentReasonCode: input.enrollmentReasonCode ?? null` to the `repo.create({...})` payload. In `closeEnrollmentService`, change the signature to accept `closureReasonCode` and add `closureReasonCode: closureReasonCode ?? null` to the `repo.update({...})` payload. Update `apps/web/src/server/repositories/center-enrollment.repository.ts` `create`/`update` input types + the Prisma `data` mapping to include `enrollmentReasonCode` and `closureReasonCode`. Update the route handler `apps/web/src/app/api/beneficiaries/[id]/enrollments/[enrollmentId]/route.ts` to pass `body.closureReasonCode` into `closeEnrollmentService`.

- [ ] **Step 5: Run the test + typecheck**

Run: `pnpm --filter @ga10/web exec vitest run src/server/services/center-enrollment.reason.test.ts && pnpm --filter @ga10/web typecheck`
Expected: PASS (1 test); typecheck 0 errors.

- [ ] **Step 6: Commit**

```bash
git add apps/web/src/server/http/schemas/case.ts apps/web/src/server/services/center-enrollment.service.ts apps/web/src/server/repositories/center-enrollment.repository.ts apps/web/src/app/api/beneficiaries/[id]/enrollments
git commit -m "feat(casper): persist enrollment + closure reason codes"
```

---

### Task 6: Activity-event multi-specialist + delivery wiring (TDD)

**Files:**
- Modify: `apps/web/src/server/http/schemas/docs-hours.ts`
- Modify: `apps/web/src/server/services/activity-event.service.ts`
- Test: `apps/web/src/server/services/activity-event.specialists.test.ts`

- [ ] **Step 1: Extend the Zod schema**

In `docs-hours.ts`, extend `activityEventCreateSchema`:

```typescript
export const activityEventCreateSchema = z
  .object({
    activityId: z.string().min(1).max(50),
    centerId: z.string().max(50).optional().nullable(),
    serviceId: z.string().max(50).optional().nullable(),
    specialistId: z.string().max(50).optional().nullable(),
    specialistIds: z.array(z.string().min(1).max(50)).max(20).optional(),
    deliveryMode: z.string().max(40).optional().nullable(),
    locationDetail: z.string().max(200).optional().nullable(),
    hours: z.number().min(0).max(9999),
    hoursKind: hoursKind.default('direct'),
    eventDate: z.string().datetime().optional(),
    notes: z.string().max(20000).optional().nullable(),
  })
  .strict();
```

- [ ] **Step 2: Write the failing test**

Create `apps/web/src/server/services/activity-event.specialists.test.ts`. First open `activity-event.service.ts` and the existing activity-event test (if any) to copy the prisma-mock shape. Assert that logging with `specialistIds: ['u1','u2']` creates two junction rows with exactly one `isCreator=true`:

```typescript
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { logEventService } from './activity-event.service';

vi.mock('./beneficiary-access', () => ({ assertBeneficiaryAccess: vi.fn().mockResolvedValue(undefined) }));

const created: any[] = [];
function makeCtx() {
  return {
    user: { id: 'u1' },
    prisma: {
      $transaction: async (fn: any) => fn(txClient),
    },
  } as any;
}
const txClient = {
  activity_event: { create: vi.fn().mockResolvedValue({ id: 'ev1' }) },
  activity_event_specialist: { create: vi.fn((args: any) => { created.push(args.data); return Promise.resolve(args.data); }) },
};

describe('logEventService — multi-specialist', () => {
  beforeEach(() => { created.length = 0; vi.clearAllMocks(); });
  it('creates one junction row per specialist with exactly one creator', async () => {
    await logEventService(makeCtx(), 'b1', {
      activityId: 'a1', hours: 1, hoursKind: 'direct', specialistIds: ['u1', 'u2'],
    } as any);
    expect(created).toHaveLength(2);
    expect(created.filter((r) => r.isCreator)).toHaveLength(1);
    expect(created.find((r) => r.isCreator).userId).toBe('u1');
  });
});
```

- [ ] **Step 3: Run it to verify it fails**

Run: `pnpm --filter @ga10/web exec vitest run src/server/services/activity-event.specialists.test.ts`
Expected: FAIL (junction not created / 0 rows).

- [ ] **Step 4: Implement — write the event + junction in a transaction**

In `activity-event.service.ts`, change `logEventService` to wrap the create in `ctx.prisma.$transaction`, persist `deliveryMode`/`locationDetail` on the event, then create the junction rows. The creator is `specialistIds[0]` if provided, else `input.specialistId ?? ctx.user.id`; de-dup the list; mark the first as `isCreator: true`. Keep `specialistId` on the event row = creator (back-compat). Apply the same junction write in `logBatchService` for each created event (creator = current user).

```typescript
const ids = (input.specialistIds?.length ? input.specialistIds : [input.specialistId ?? ctx.user?.id])
  .filter((x): x is string => !!x);
const unique = [...new Set(ids)];
// inside the transaction, after creating `event`:
for (let i = 0; i < unique.length; i++) {
  await tx.activity_event_specialist.create({
    data: { activityEventId: event.id, userId: unique[i]!, isCreator: i === 0 },
  });
}
```

- [ ] **Step 5: Run the test + typecheck**

Run: `pnpm --filter @ga10/web exec vitest run src/server/services/activity-event.specialists.test.ts && pnpm --filter @ga10/web typecheck`
Expected: PASS (1 test); typecheck 0 errors.

- [ ] **Step 6: Commit**

```bash
git add apps/web/src/server/http/schemas/docs-hours.ts apps/web/src/server/services/activity-event.service.ts
git commit -m "feat(casper): multi-specialist junction + deliveryMode/locationDetail on activity events"
```

---

### Task 7: `beneficiary_contact` service (TDD)

**Files:**
- Create: `apps/web/src/server/repositories/beneficiary-contact.repository.ts`
- Create: `apps/web/src/server/services/beneficiary-contact.service.ts`
- Create: `apps/web/src/server/http/schemas/contact.ts`
- Create: `apps/web/src/app/api/beneficiaries/[id]/contacts/route.ts`
- Create: `apps/web/src/app/api/beneficiaries/[id]/contacts/[contactId]/route.ts`
- Test: `apps/web/src/server/services/beneficiary-contact.test.ts`

- [ ] **Step 1: Write the Zod schema**

Create `apps/web/src/server/http/schemas/contact.ts`:

```typescript
import { z } from 'zod';

export const contactUpsertSchema = z
  .object({
    firstName: z.string().min(1).max(100),
    lastName: z.string().min(1).max(100),
    relationship: z.string().min(1).max(50),
    primaryContact: z.boolean().default(false),
    phone: z.string().max(50).optional().nullable(),
    email: z.string().email().max(100).optional().nullable(),
    notes: z.string().max(20000).optional().nullable(),
  })
  .strict();

export type ContactUpsertInput = z.infer<typeof contactUpsertSchema>;
```

- [ ] **Step 2: Write the repository**

Create `apps/web/src/server/repositories/beneficiary-contact.repository.ts`:

```typescript
import type { PrismaClient } from '@prisma/client';
import type { ContactUpsertInput } from '../http/schemas/contact';

export function listByBeneficiary(prisma: PrismaClient, beneficiaryId: string) {
  return prisma.beneficiary_contact.findMany({
    where: { beneficiaryId, softDelete: false },
    orderBy: [{ primaryContact: 'desc' }, { lastName: 'asc' }],
  });
}

export function findById(prisma: PrismaClient, id: string) {
  return prisma.beneficiary_contact.findUnique({ where: { id } });
}

export function create(prisma: PrismaClient, beneficiaryId: string, data: ContactUpsertInput, createdBy: string | null) {
  return prisma.beneficiary_contact.create({ data: { ...data, beneficiaryId, createdBy } });
}

export function update(prisma: PrismaClient, id: string, data: Partial<ContactUpsertInput>) {
  return prisma.beneficiary_contact.update({ where: { id }, data });
}

export function softDelete(prisma: PrismaClient, id: string) {
  return prisma.beneficiary_contact.update({ where: { id }, data: { softDelete: true } });
}

/** Clear primaryContact on all other (non-deleted) contacts of a beneficiary. */
export function clearOtherPrimaries(prisma: PrismaClient, beneficiaryId: string, exceptId: string) {
  return prisma.beneficiary_contact.updateMany({
    where: { beneficiaryId, softDelete: false, primaryContact: true, id: { not: exceptId } },
    data: { primaryContact: false },
  });
}
```

- [ ] **Step 3: Write the failing test**

Create `apps/web/src/server/services/beneficiary-contact.test.ts`:

```typescript
import { describe, it, expect, vi, beforeEach } from 'vitest';
import * as repo from '../repositories/beneficiary-contact.repository';
import { createContactService } from './beneficiary-contact.service';

vi.mock('../repositories/beneficiary-contact.repository');
vi.mock('./beneficiary-access', () => ({ assertBeneficiaryAccess: vi.fn().mockResolvedValue(undefined) }));

const ctx = { user: { id: 'u1' }, prisma: {} } as any;

describe('createContactService — single primary', () => {
  beforeEach(() => vi.clearAllMocks());
  it('clears other primaries when the new contact is primary', async () => {
    vi.mocked(repo.create).mockResolvedValue({ id: 'k1', primaryContact: true } as any);
    await createContactService(ctx, 'b1', {
      firstName: 'A', lastName: 'B', relationship: 'mother', primaryContact: true,
    } as any);
    expect(repo.clearOtherPrimaries).toHaveBeenCalledWith(ctx.prisma, 'b1', 'k1');
  });
  it('does NOT clear primaries when the new contact is not primary', async () => {
    vi.mocked(repo.create).mockResolvedValue({ id: 'k2', primaryContact: false } as any);
    await createContactService(ctx, 'b1', {
      firstName: 'A', lastName: 'B', relationship: 'father', primaryContact: false,
    } as any);
    expect(repo.clearOtherPrimaries).not.toHaveBeenCalled();
  });
});
```

- [ ] **Step 4: Run it to verify it fails**

Run: `pnpm --filter @ga10/web exec vitest run src/server/services/beneficiary-contact.test.ts`
Expected: FAIL — cannot find module `./beneficiary-contact.service`.

- [ ] **Step 5: Write the service**

Create `apps/web/src/server/services/beneficiary-contact.service.ts`:

```typescript
import type { RequestContext } from '../http/context';
import { NotFoundError } from '../http/errors';
import { assertBeneficiaryAccess } from './beneficiary-access';
import * as repo from '../repositories/beneficiary-contact.repository';
import type { ContactUpsertInput } from '../http/schemas/contact';

export async function listContactsService(ctx: RequestContext, beneficiaryId: string) {
  await assertBeneficiaryAccess(ctx, beneficiaryId, 'read');
  return repo.listByBeneficiary(ctx.prisma, beneficiaryId);
}

export async function createContactService(ctx: RequestContext, beneficiaryId: string, input: ContactUpsertInput) {
  await assertBeneficiaryAccess(ctx, beneficiaryId, 'write');
  const row = await repo.create(ctx.prisma, beneficiaryId, input, ctx.user?.id ?? null);
  if (row.primaryContact) await repo.clearOtherPrimaries(ctx.prisma, beneficiaryId, row.id);
  return row;
}

async function assertContactInBeneficiary(ctx: RequestContext, beneficiaryId: string, contactId: string) {
  const c = await repo.findById(ctx.prisma, contactId);
  if (!c || c.beneficiaryId !== beneficiaryId || c.softDelete) throw new NotFoundError('contact_not_found');
  return c;
}

export async function updateContactService(
  ctx: RequestContext,
  beneficiaryId: string,
  contactId: string,
  input: ContactUpsertInput,
) {
  await assertBeneficiaryAccess(ctx, beneficiaryId, 'write');
  await assertContactInBeneficiary(ctx, beneficiaryId, contactId);
  const row = await repo.update(ctx.prisma, contactId, input);
  if (row.primaryContact) await repo.clearOtherPrimaries(ctx.prisma, beneficiaryId, row.id);
  return row;
}

export async function deleteContactService(ctx: RequestContext, beneficiaryId: string, contactId: string) {
  await assertBeneficiaryAccess(ctx, beneficiaryId, 'write');
  await assertContactInBeneficiary(ctx, beneficiaryId, contactId);
  return repo.softDelete(ctx.prisma, contactId);
}
```

- [ ] **Step 6: Run the test to verify it passes**

Run: `pnpm --filter @ga10/web exec vitest run src/server/services/beneficiary-contact.test.ts`
Expected: PASS (2 tests).

- [ ] **Step 7: Add the route handlers**

Create the two route files mirroring the existing nested beneficiary routes (open `apps/web/src/app/api/beneficiaries/[id]/enrollments/route.ts` to copy the exact context/withRoute helper and error-handling pattern):

`contacts/route.ts` → `GET` (listContactsService) + `POST` (contactUpsertSchema → createContactService).
`contacts/[contactId]/route.ts` → `PATCH` (contactUpsertSchema → updateContactService) + `DELETE` (deleteContactService).

- [ ] **Step 8: Typecheck**

Run: `pnpm --filter @ga10/web typecheck`
Expected: 0 errors.

- [ ] **Step 9: Commit**

```bash
git add apps/web/src/server/repositories/beneficiary-contact.repository.ts apps/web/src/server/services/beneficiary-contact.service.ts apps/web/src/server/services/beneficiary-contact.test.ts apps/web/src/server/http/schemas/contact.ts "apps/web/src/app/api/beneficiaries/[id]/contacts"
git commit -m "feat(casper): beneficiary_contact repository, service (single-primary), zod + REST routes"
```

---

### Task 8: Slice 0 verification gate

**Files:** none (verification only)

- [ ] **Step 1: Full typecheck**

Run: `pnpm --filter @ga10/web typecheck`
Expected: 0 errors.

- [ ] **Step 2: Run the slice's unit tests**

Run: `pnpm --filter @ga10/web exec vitest run src/server/services/case-code.test.ts src/server/services/center-enrollment.reason.test.ts src/server/services/activity-event.specialists.test.ts src/server/services/beneficiary-contact.test.ts`
Expected: all PASS (7 tests total).

- [ ] **Step 3: DB smoke — new columns + tables exist**

Run: `pnpm --filter @ga10/web exec tsx -e "import {PrismaClient} from '@prisma/client'; const p=new PrismaClient(); Promise.all([p.beneficiary.findFirst({select:{caseCode:true,caseType:true,assignedWorkerId:true,referralDate:true}}), p.beneficiary_contact.count(), p.activity_event_specialist.count()]).then(([b,c,s])=>{console.log('ok',{b,c,s}); process.exit(0)}).catch(e=>{console.error(e);process.exit(1)})"`
Expected: prints `ok {...}`, exit 0 (no unknown-column/table errors).

- [ ] **Step 4: Confirm caseCodes were assigned to seed data**

Run: `pnpm --filter @ga10/web exec tsx -e "import {PrismaClient} from '@prisma/client'; const p=new PrismaClient(); p.beneficiary.count({where:{caseCode:{not:null},softDelete:false}}).then(n=>{console.log('with caseCode',n); process.exit(n>0?0:1)})"`
Expected: `with caseCode 25` (or however many seeded), exit 0.

---

## Self-Review notes

- **Spec coverage (Slice 0 portion):** schema deltas (✓ Task 1), catalogs (✓ Task 2), backfill (✓ Task 3), caseCode generation (✓ Task 4), enrollment reasons (✓ Task 5), multi-specialist/delivery (✓ Task 6), beneficiary_contact backend (✓ Task 7). UI for these lands in slices 1–4 (out of this plan's scope by design).
- **Open decisions from the spec resolved here:** `caseCode` = `FOC-<office.code>-<seq4>` using the existing `office.code`; `relationship`/`delivery_mode` modeled as catalogs (Task 2).
- **Deferred to later slices:** the Zod input for `caseType`/`assignedWorkerId`/`referralDate` on the beneficiary create/edit form-engine binding (Slice 1), all UI, global log-hours endpoint shape, case-feed aggregation.
