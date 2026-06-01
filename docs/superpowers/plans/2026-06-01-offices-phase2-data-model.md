# Offices Refactor — Phase 2 (Data Model) Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: superpowers:subagent-driven-development / executing-plans. Steps use `- [ ]`.

**Goal:** Migrate the `office` data model to its target shape — `typeId` String→enum `OfficeType`, `hours` VarChar(50)→Json (`OperatingHours[]`), add 4 structured address columns, make `softDelete`/`status` non-null — and finalize the Phase-1-deferred drops (`office_ai_settings` table + `office.object_field` column) in ONE consolidated migration. Update Zod, repository, service, client API, and seed accordingly. `updatedAt` stays `Float`.

**Architecture:** All `schema.prisma` edits + code updates are done first and verified with `prisma generate` + typecheck (the generated client reflects the new schema WITHOUT touching the DB). The single destructive migration is generated with `--create-only`, the SQL is reviewed by the human, and only applied after explicit confirmation (controller gate — Task 8).

**Tech Stack:** Prisma + PostgreSQL, Zod, TypeScript, Vitest.

Reference spec: `docs/superpowers/specs/2026-06-01-offices-refactor-design.md` §4. Branch: `offices-refactor` (continues from Phase 1, HEAD `7b935f4`). Decisions: keep `/admin/offices`; keep `updatedAt` Float; `typeId` stays nullable.

Key facts (verified): seed creates only 3 offices (HQ/NORTH/SOUTH) with `typeId`/`hours` = null, `status`=true; no real data to map. `typeId` has no conditional logic anywhere. Enum migration template: `apps/web/prisma/migrations/20260527183757_translation_manager_rebuild/migration.sql`.

`OperatingHours = { days: string; openTime: string; closeTime: string }`.

---

## Task 1: Schema edits + generate (no migrate)

**Files:** Modify `apps/web/prisma/schema.prisma`

- [ ] **Step 1: Add the `OfficeType` enum**

Add near the other enums (e.g. just above `model office`):
```prisma
enum OfficeType {
  HQ
  REGIONAL_OFFICE
  HOSPITAL
  CLINIC
  PHARMACY
  LABORATORY
  ADMINISTRATIVE
  WAREHOUSE
  FIELD_OFFICE
  OTHER
}
```

- [ ] **Step 2: Edit the `office` model fields**

In `model office { ... }`:
- Change `typeId String? @map("type_id") @db.VarChar(50)` to:
  ```prisma
  typeId             OfficeType? @map("type_id")
  ```
- Change `hours String? @db.VarChar(50)` to:
  ```prisma
  hours              Json?
  ```
- Change `softDelete Boolean? @default(false) @map("soft_delete")` to:
  ```prisma
  softDelete         Boolean   @default(false) @map("soft_delete")
  ```
- Change `status Boolean? @default(true)` to:
  ```prisma
  status             Boolean   @default(true)
  ```
- Add these four columns (next to the existing `address` field group):
  ```prisma
  addressStreet      String?   @map("address_street") @db.VarChar(200)
  addressPostalCode  String?   @map("address_postal_code") @db.VarChar(20)
  addressCity        String?   @map("address_city") @db.VarChar(100)
  addressCountry     String?   @map("address_country") @db.VarChar(100)
  ```
- Leave `updatedAt Float @default(10) @map("updated_at")` UNCHANGED. (`object_field` and `office_ai_settings` were already removed from the schema in Phase 1.)
- Keep the `@@index([typeId], map: "office_type_id")` — it still works on the enum column.

- [ ] **Step 3: Regenerate client (NO migrate) + validate**

```bash
cd /home/abel/tutator-dev/gallium/gallium-10
DATABASE_URL="postgresql://x:x@localhost:5432/x" pnpm --filter @ga10/web exec prisma generate
DATABASE_URL="postgresql://x:x@localhost:5432/x" pnpm --filter @ga10/web exec prisma validate
```
Expected: "Generated Prisma Client" + "schema is valid". (DATABASE_URL is a dummy placeholder only to satisfy the env check; generate/validate do not touch the DB.)

- [ ] **Step 4: Commit** (stage only schema.prisma; never `scripts/decommission.sh`)
```bash
git add apps/web/prisma/schema.prisma
git commit -m "feat(offices): office model schema — OfficeType enum, hours Json, address cols, non-null flags"
```

---

## Task 2: Update Zod schemas

**Files:** Modify `apps/web/src/server/http/schemas/office.ts`

- [ ] **Step 1: Replace the file contents**

Replace `apps/web/src/server/http/schemas/office.ts` with:
```ts
import { z } from 'zod';
import { OfficeType } from '@prisma/client';

export const operatingHoursSchema = z.object({
  days: z.string().min(1).max(50),
  openTime: z.string().regex(/^\d{2}:\d{2}$/, 'HH:MM'),
  closeTime: z.string().regex(/^\d{2}:\d{2}$/, 'HH:MM'),
});

const baseFields = {
  name: z.string().max(100).optional(),
  typeId: z.nativeEnum(OfficeType).optional().nullable(),
  icon: z.string().max(50).optional(),
  countryCt: z.string().max(50).optional(),
  address: z.string().max(2000).optional(),
  addressStreet: z.string().max(200).optional().nullable(),
  addressPostalCode: z.string().max(20).optional().nullable(),
  addressCity: z.string().max(100).optional().nullable(),
  addressCountry: z.string().max(100).optional().nullable(),
  regionCt: z.string().max(50).optional(),
  cityCt: z.string().max(50).optional(),
  gpsCoordinates: z.string().max(50).optional(),
  hours: z.array(operatingHoursSchema).max(7).optional().nullable(),
  phone: z.string().max(100).optional(),
  notes: z.string().max(10000).optional(),
};

export const officeCreateSchema = z
  .object({
    code: z.string().min(1).max(50).regex(/^[a-zA-Z0-9_-]+$/, 'Letters, numbers, hyphens, underscores only'),
    parentId: z.string().uuid().optional(),
    ...baseFields,
  })
  .strict();

export const officeUpdateSchema = z
  .object({
    code: z.string().min(1).max(50).regex(/^[a-zA-Z0-9_-]+$/).optional(),
    status: z.boolean().optional(),
    ...baseFields,
  })
  .strict();

export const officeMoveSchema = z
  .object({
    parentId: z.string().uuid().nullable(),
  })
  .strict();

export const officeListQuerySchema = z.object({
  tree: z.coerce.boolean().optional(),
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  search: z.string().max(100).optional(),
});

export type OperatingHours = z.infer<typeof operatingHoursSchema>;
export type OfficeCreateInput = z.infer<typeof officeCreateSchema>;
export type OfficeUpdateInput = z.infer<typeof officeUpdateSchema>;
export type OfficeMoveInput = z.infer<typeof officeMoveSchema>;
export type OfficeListQuery = z.infer<typeof officeListQuerySchema>;
```

- [ ] **Step 2: Commit**
```bash
git add apps/web/src/server/http/schemas/office.ts
git commit -m "feat(offices): Zod schema — OfficeType enum, structured hours, address fields"
```

---

## Task 3: Update the repository

**Files:** Modify `apps/web/src/server/repositories/office.repository.ts`

- [ ] **Step 1: Update imports, DEFAULT_SELECT and OfficeRow**

At the top of the file the import is `import { Prisma, type PrismaClient } from '@prisma/client';`. Add the `OfficeType` type import:
```ts
import { Prisma, type PrismaClient, type OfficeType } from '@prisma/client';
```

In `DEFAULT_SELECT`, add the new selectable fields (place after `address: true,` and include the budget):
```ts
  addressStreet: true,
  addressPostalCode: true,
  addressCity: true,
  addressCountry: true,
  aiMonthlyLimitUsd: true,
```
(The object already has `typeId`, `hours`, `softDelete`, `status`, etc.)

Replace the `OfficeRow` type with:
```ts
export type OfficeRow = {
  id: string;
  name: string | null;
  code: string;
  typeId: OfficeType | null;
  icon: string | null;
  countryCt: string | null;
  address: string | null;
  addressStreet: string | null;
  addressPostalCode: string | null;
  addressCity: string | null;
  addressCountry: string | null;
  regionCt: string | null;
  cityCt: string | null;
  gpsCoordinates: string | null;
  hours: Prisma.JsonValue;
  phone: string | null;
  notes: string | null;
  officeDependencyId: string | null;
  softDelete: boolean;
  status: boolean;
  aiMonthlyLimitUsd: number;
  createdAt: Date | null;
};
```

- [ ] **Step 2: Update `createOffice` and `updateOffice` data typing**

These functions accept a data object and write it. Find the `createOffice` and `updateOffice` function signatures. Widen their accepted `data` to include the new fields by typing the parameter as `Prisma.officeUncheckedCreateInput`/`Prisma.officeUncheckedUpdateInput` if they aren't already, OR (if they use an explicit inline type) add: `typeId?: OfficeType | null; hours?: Prisma.InputJsonValue | typeof Prisma.JsonNull; addressStreet?: string | null; addressPostalCode?: string | null; addressCity?: string | null; addressCountry?: string | null;`. Read the current signatures and adapt minimally so the service can pass these fields. Keep `updatedAt: Date.now()` writes as they are (Float convention).

> Implementer note: read the actual `createOffice`/`updateOffice` bodies first; they currently build a Prisma `data` object. The cleanest change is to let them accept and forward the new optional fields. If they already spread a typed input, just ensure the input type includes the new fields. Do NOT change the `updatedAt: Date.now()` lines.

- [ ] **Step 3: Typecheck**
```bash
cd /home/abel/tutator-dev/gallium/gallium-10
DATABASE_URL="postgresql://x:x@localhost:5432/x" pnpm --filter @ga10/web typecheck
```
Expected: the repository compiles against the regenerated client. (Other files may error until Tasks 4-5 land — that's OK; focus on repository.ts errors here. If only office.service.ts / lib errors remain, proceed; they're fixed next.)

- [ ] **Step 4: Commit**
```bash
git add apps/web/src/server/repositories/office.repository.ts
git commit -m "feat(offices): repository — select+type new office fields (enum, hours, address, budget)"
```

---

## Task 4: Update the service

**Files:** Modify `apps/web/src/server/services/office.service.ts`

- [ ] **Step 1: Update the input interfaces and mappings**

At the top, add the import for the enum and OperatingHours type:
```ts
import type { OfficeType } from '@prisma/client';
import type { OperatingHours } from '../http/schemas/office';
```

Update `OfficeCreateInput`:
```ts
export interface OfficeCreateInput {
  name?: string;
  code: string;
  typeId?: OfficeType | null;
  icon?: string;
  countryCt?: string;
  address?: string;
  addressStreet?: string | null;
  addressPostalCode?: string | null;
  addressCity?: string | null;
  addressCountry?: string | null;
  regionCt?: string;
  cityCt?: string;
  gpsCoordinates?: string;
  hours?: OperatingHours[] | null;
  phone?: string;
  notes?: string;
  parentId?: string;
}
```

Update `OfficeUpdateInput` the same way (no `parentId`, add `status?: boolean;`):
```ts
export interface OfficeUpdateInput {
  name?: string;
  code?: string;
  typeId?: OfficeType | null;
  icon?: string;
  countryCt?: string;
  address?: string;
  addressStreet?: string | null;
  addressPostalCode?: string | null;
  addressCity?: string | null;
  addressCountry?: string | null;
  regionCt?: string;
  cityCt?: string;
  gpsCoordinates?: string;
  hours?: OperatingHours[] | null;
  phone?: string;
  notes?: string;
  status?: boolean;
}
```

In `createOfficeService`, extend the object passed to `createOffice(ctx.prisma, { ... })` to include the new fields:
```ts
    addressStreet: input.addressStreet,
    addressPostalCode: input.addressPostalCode,
    addressCity: input.addressCity,
    addressCountry: input.addressCountry,
```
and ensure `typeId: input.typeId,` and `hours: input.hours ?? undefined,` are passed (hours must be forwarded as a JSON value; pass `input.hours ?? Prisma.JsonNull` is also acceptable — but simplest: forward `input.hours` and let the repository handle JSON. If the repository data type is `Prisma.InputJsonValue`, map `hours: input.hours ?? undefined`). Read the repository's accepted type from Task 3 and match it.

In `updateOfficeService`, do the same for the `updateOffice(ctx.prisma, id, { ... })` call (add the 4 address fields; keep `status: input.status`).

> Implementer note: `hours` flows from `OperatingHours[]` (Zod) → repository Json. If the repository expects `Prisma.InputJsonValue`, an `OperatingHours[]` is assignable (array of plain objects). If TS complains, cast at the service boundary: `hours: input.hours as Prisma.InputJsonValue | undefined` with import `{ Prisma }` from `@prisma/client`. Prefer no cast if it compiles.

- [ ] **Step 2: Typecheck**
```bash
DATABASE_URL="postgresql://x:x@localhost:5432/x" pnpm --filter @ga10/web typecheck
```
Expected: service + repository compile. (lib/api/office.ts may still error until Task 5.)

- [ ] **Step 3: Commit**
```bash
git add apps/web/src/server/services/office.service.ts
git commit -m "feat(offices): service — accept and forward enum/hours/address fields"
```

---

## Task 5: Update the client API types

**Files:** Modify `apps/web/src/lib/api/office.ts`

This is a `'use client'`-reachable module; it MUST NOT import from `@prisma/client`. Define the enum union and OperatingHours locally.

- [ ] **Step 1: Add shared client types and update OfficeRow + inputs**

Near the top (after the `call` helper), add:
```ts
export type OfficeType =
  | 'HQ' | 'REGIONAL_OFFICE' | 'HOSPITAL' | 'CLINIC' | 'PHARMACY'
  | 'LABORATORY' | 'ADMINISTRATIVE' | 'WAREHOUSE' | 'FIELD_OFFICE' | 'OTHER';

export interface OperatingHours {
  days: string;
  openTime: string;
  closeTime: string;
}
```

Replace the `OfficeRow` interface with:
```ts
export interface OfficeRow {
  id: string;
  name: string | null;
  code: string;
  typeId: OfficeType | null;
  icon: string | null;
  countryCt: string | null;
  address: string | null;
  addressStreet: string | null;
  addressPostalCode: string | null;
  addressCity: string | null;
  addressCountry: string | null;
  regionCt: string | null;
  cityCt: string | null;
  gpsCoordinates: string | null;
  hours: OperatingHours[] | null;
  phone: string | null;
  notes: string | null;
  officeDependencyId: string | null;
  softDelete: boolean;
  status: boolean;
  aiMonthlyLimitUsd: number;
  createdAt: string | null;
}
```

Update `OfficeCreateInput` — change `typeId?: string;` to `typeId?: OfficeType;`, change `hours?: string;` to `hours?: OperatingHours[];`, and add `addressStreet?: string; addressPostalCode?: string; addressCity?: string; addressCountry?: string;`.

Update `OfficeUpdateInput` the same way (keep `status?: boolean;`).

- [ ] **Step 2: Typecheck**
```bash
DATABASE_URL="postgresql://x:x@localhost:5432/x" pnpm --filter @ga10/web typecheck
```
Expected: the web app typechecks. NOTE: `OfficeForm.tsx` currently binds `hours` as a plain string input and `typeId` as a free dropdown — if these now produce type errors, make the MINIMAL change to keep them compiling (e.g. cast or temporarily coerce), and add a `// TODO(phase4): structured hours editor / enum dropdown` comment. The full HoursEditor + enum dropdown are built in Phase 4. Do NOT build them here. If OfficeForm still compiles as-is, leave it untouched.

- [ ] **Step 3: Commit**
```bash
git add apps/web/src/lib/api/office.ts apps/web/src/components/offices/OfficeForm.tsx
git commit -m "feat(offices): client API types — OfficeType union, OperatingHours, address fields"
```
(Only add OfficeForm.tsx if you had to touch it.)

---

## Task 6: Update the seed with sample office data

**Files:** Modify `apps/web/prisma/seed.ts`

So Tree badges and the Map render in dev/e2e, give the 3 seeded offices a type, city, GPS, icon, and hours.

- [ ] **Step 1: HQ office** — in `seedHQOffice()` (~line 175), change the `create` block to:
```ts
    create: {
      id: HQ_OFFICE_ID,
      name: 'Headquarters',
      code: 'HQ',
      typeId: 'HQ',
      icon: '🏢',
      countryCt: 'United States',
      cityCt: 'New York',
      gpsCoordinates: '40.7128,-74.0060',
      hours: [{ days: 'Mon-Fri', openTime: '09:00', closeTime: '17:00' }],
      status: true,
      updatedAt: Date.now(),
    },
```

- [ ] **Step 2: NORTH office** — in `seedDemoData()` (~line 1376), change its `create` block to:
```ts
    create: {
      id: 'seed-office-north-00000000000000',
      name: 'Regional Office - North',
      code: 'NORTH',
      typeId: 'REGIONAL_OFFICE',
      icon: '🌎',
      countryCt: 'United States',
      cityCt: 'Boston',
      gpsCoordinates: '42.3601,-71.0589',
      officeDependencyId: HQ_OFFICE_ID,
      status: true,
      updatedAt: Date.now(),
    },
```

- [ ] **Step 3: SOUTH office** — change its `create` block to:
```ts
    create: {
      id: 'seed-office-south-00000000000000',
      name: 'Regional Office - South',
      code: 'SOUTH',
      typeId: 'REGIONAL_OFFICE',
      icon: '🌏',
      countryCt: 'United States',
      cityCt: 'Miami',
      gpsCoordinates: '25.7617,-80.1918',
      officeDependencyId: HQ_OFFICE_ID,
      status: true,
      updatedAt: Date.now(),
    },
```
(Leave the `update: { updatedAt: Date.now() }` branches as they are. `typeId: 'HQ'` etc. are accepted because the Prisma client now types `typeId` as the `OfficeType` enum and these are valid members. `hours` is a JSON array.)

- [ ] **Step 4: Typecheck the seed compiles**
```bash
DATABASE_URL="postgresql://x:x@localhost:5432/x" pnpm --filter @ga10/web typecheck
```
Expected: passes (seed is included in the web tsconfig project; if not, this is a no-op and the seed is validated when run in Task 8).

- [ ] **Step 5: Commit**
```bash
git add apps/web/prisma/seed.ts
git commit -m "feat(offices): seed sample office type/city/gps/hours for tree+map"
```

---

## Task 7: Code gate (no DB yet)

- [ ] **Step 1: Full web + worker typecheck**
```bash
cd /home/abel/tutator-dev/gallium/gallium-10
DATABASE_URL="postgresql://x:x@localhost:5432/x" pnpm --filter @ga10/web typecheck
DATABASE_URL="postgresql://x:x@localhost:5432/x" pnpm --filter @ga10/worker typecheck
```
Expected: both pass. The generated Prisma client already reflects the new schema, so all code (repo/service/schema/client/seed) compiles against the target model WITHOUT the DB having migrated yet.

- [ ] **Step 2: Run office unit tests**
```bash
pnpm --filter @ga10/web test -- src/server/services/office.service.test.ts src/components/offices/OfficeForm.test.tsx src/server/prisma-audit.test.ts
```
Expected: pass (update mocked office fixtures to satisfy the new non-null `softDelete`/`status` and added fields if a fixture is typed as `OfficeRow`; make minimal fixture fixes so these tests stay green).

- [ ] **Step 3: Commit any test fixups**
```bash
git add -A -- apps/web/src/server apps/web/src/components/offices
git commit -m "test(offices): align office fixtures with new model fields" || echo "nothing to commit"
```
(Stage explicitly; never `scripts/decommission.sh`.)

---

## Task 8: Generate, REVIEW, confirm, apply the migration (controller gate)

> **This task is executed by the controller, not a fire-and-forget subagent.** The migration is destructive (column type changes + DROP TABLE + DROP COLUMN). Generate the SQL, present it to the human, and STOP for explicit confirmation before applying.

- [ ] **Step 1: Ensure DB is reachable** — confirm Postgres is up (`docker compose up -d` if needed) and `DATABASE_URL` is set in `apps/web/.env`.

- [ ] **Step 2: Generate the migration WITHOUT applying**
```bash
cd /home/abel/tutator-dev/gallium/gallium-10
pnpm --filter @ga10/web exec prisma migrate dev --name refactor_office_model --create-only
```
This writes `apps/web/prisma/migrations/<ts>_refactor_office_model/migration.sql` capturing ALL pending diffs: create enum `OfficeType`, alter `type_id`→enum, alter `hours`→jsonb, add 4 address columns, set `soft_delete`/`status` NOT NULL, DROP `object_field`, DROP TABLE `office_ai_settings` (+ FK/indexes). It does NOT touch the DB yet.

- [ ] **Step 3: REVIEW & harden the generated SQL** — open the migration.sql and ensure it is safe:
  - `type_id` change includes a `USING (type_id::"OfficeType")` clause (Prisma usually emits this for enum casts; if it instead drops+recreates the column, rewrite to an `ALTER COLUMN ... TYPE ... USING` to avoid data loss).
  - `hours` change to `jsonb`: if Prisma emits a plain `SET DATA TYPE jsonb` it will fail on non-empty text; since all values are NULL it is safe, but add `USING (CASE WHEN hours IS NULL OR hours = '' THEN NULL ELSE jsonb_build_array(jsonb_build_object('days', hours, 'openTime', '', 'closeTime', '')) END)` defensively.
  - Before `SET NOT NULL` on `soft_delete`/`status`, prepend `UPDATE "office" SET soft_delete = false WHERE soft_delete IS NULL;` and `UPDATE "office" SET status = true WHERE status IS NULL;`.
  - Confirm the `office_ai_settings` DROP TABLE drops its FK + indexes first (Prisma handles this).
  - `object_field` → `DROP COLUMN`.
  - `updated_at` must NOT appear (stays Float).

- [ ] **Step 4: PRESENT the final SQL to the human and STOP.** Wait for explicit "apply" confirmation. Do not run apply/reset/seed before that.

- [ ] **Step 5 (after confirmation): Apply + generate + seed**
```bash
cd /home/abel/tutator-dev/gallium/gallium-10
pnpm --filter @ga10/web exec prisma migrate dev
pnpm --filter @ga10/web exec prisma generate
pnpm --filter @ga10/web run db:seed
```
Expected: migration applies cleanly; seed runs idempotently; offices have type/city/gps/hours.

- [ ] **Step 6: Verify the DB shape**
```bash
pnpm --filter @ga10/web exec prisma validate
# sanity query (optional): check the 3 seeded offices have typeId + hours
```

- [ ] **Step 7: Commit the migration**
```bash
git add apps/web/prisma/migrations
git commit -m "feat(offices): migration — OfficeType enum, hours Json, address cols, non-null; drop office_ai_settings + object_field"
```

---

## Self-Review notes (author)

- **Spec coverage (§4):** enum (T1), hours Json (T1/T2/T5), 4 address cols (T1-T5), non-null softDelete/status (T1 + migration backfill T8.3), drop office_ai_settings table + object_field column (T8, deferred from P1), Zod (T2), repo (T3), service (T4), client (T5), seed (T6). updatedAt stays Float (T1 explicit — correct).
- **Order safety:** schema + `prisma generate` first → all code typechecks against the new client → DB migration last behind the human gate. The generated client and the live DB are briefly out of sync between T1 and T8; this only matters for code that actually queries the DB (integration/e2e), which are not run until after T8.
- **No placeholders:** exact field lists, types, seed blocks, and SQL hardening steps given. OfficeForm deep changes explicitly deferred to Phase 4 (only keep-it-compiling tweaks allowed here).
- **Type consistency:** server uses `@prisma/client` `OfficeType`; client uses a local `OfficeType` string union (must not import `@prisma/client`). `OperatingHours` defined in Zod (server) and mirrored in the client module. Repo `hours` typed `Prisma.JsonValue`; client `hours` typed `OperatingHours[] | null` (network boundary).
