# Bloque 1 — Modelo organizacional (Centros / Servicios / Actividades) — Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use superpowers:subagent-driven-development (recommended) or superpowers:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Migrar el modelo organizacional del legacy Casper (Centros, Servicios, Actividades + sus vinculaciones jerárquicas + el picker "actividades por centro") al stack actual de gallium-10, adaptando la lógica, sin copiar código ni diseño.

**Architecture:** Tres catálogos (`center`, `service`, `activity`) como modelos Prisma con código inmutable e i18n por columnas JSON (convención `catalog`). Tres tablas join gestionables (`center_service`, `service_activity`, `office_center`) con `sortOrder`, toggle on/off y **attach idempotente con undelete**. Servicios funcionales en `apps/web/src/server/services/*.service.ts` (estilo `office.service`), repositorios en `repositories/*.repository.ts`, validación zod en `http/schemas/*`, Route Handlers `withAuth`, listados con `createListService` + `DataBrowser`. Tests con Vitest (mock de repo + acl).

**Tech Stack:** Next.js App Router, Prisma (MySQL/MariaDB), zod, Vitest, Casbin, next-intl, PrimeReact DataBrowser.

**Base branch:** `feat/legacy-casper-migration` (creada desde `dev`), worktree `/home/abel/tutator-dev/gallium/gallium-10-migracion`.

**Spec de referencia:** `docs/superpowers/specs/2026-06-17-migracion-legacy-casper-design.md` (ítems 1, 2, 3).

---

## Decisiones de adaptación (locked)

1. **i18n por columnas JSON** (`nameTranslations`, `descriptionTranslations`) siguiendo el modelo `catalog`, en lugar de tablas `*_translation` separadas del legacy. Menos tablas, misma capacidad. `name`/`description` son el valor por defecto; el resto de idiomas viven en el JSON.
2. **Código inmutable**: regex `^[A-Z][A-Z0-9-]{1,15}$` (2–16 chars), validado en zod y único en BD. Nunca actualizable (se omite del schema de update).
3. **`updatedAt` Float (epoch segundos)** como en `office`: en cada escritura se setea `Math.floor(Date.now()/1000)`.
4. **IDs** `uuid()` `@db.VarChar(50)`, `softDelete Boolean @default(false)`, `status Boolean @default(true)` — convención gallium.
5. **Solo oficinas leaf alojan centros**: al adjuntar `office_center`, rechazar (422) si `office.typeId` no es el tipo "leaf/operacional". En gallium el enum es `OfficeType`; usar el valor leaf real (verificar en el enum: el handler debe rechazar tipos hub/contenedor).
6. **Picker actividades-por-centro**: replica el join de 3 niveles con dedup por actividad y resolución de label por idioma de UI. El **caché de cliente + invalidación WS** se deja como *follow-up* (ver Task 16) porque el patrón `catalog:changed` vive en la rama `feat/catalog-client-cache-ws`, aún no en `dev`.

---

## File Structure

**Crear:**
- `apps/web/prisma/schema.prisma` — (MODIFICAR) añadir 6 modelos + back-relations en `office`.
- `apps/web/src/server/http/schemas/organization.ts` — zod schemas de las 3 entidades + joins.
- `apps/web/src/server/repositories/center.repository.ts`
- `apps/web/src/server/repositories/service.repository.ts`
- `apps/web/src/server/repositories/activity.repository.ts`
- `apps/web/src/server/repositories/org-link.repository.ts` — join genérico (attach/undelete/reorder/toggle/findBy).
- `apps/web/src/server/services/center.service.ts` (+ `.test.ts`)
- `apps/web/src/server/services/service.service.ts` (+ `.test.ts`)
- `apps/web/src/server/services/activity.service.ts` (+ `.test.ts`)
- `apps/web/src/server/services/org-link.service.ts` (+ `.test.ts`)
- `apps/web/src/server/services/org-picker.service.ts` (+ `.test.ts`) — activities-by-center.
- `apps/web/src/app/api/admin/centers/route.ts`, `.../centers/[id]/route.ts`
- `apps/web/src/app/api/admin/services/route.ts`, `.../services/[id]/route.ts`
- `apps/web/src/app/api/admin/activities/route.ts`, `.../activities/[id]/route.ts`
- `apps/web/src/app/api/admin/centers/[id]/services/route.ts` (attach/list) + `.../services/order/route.ts` + `.../services/[linkId]/route.ts` (toggle/detach)
- `apps/web/src/app/api/admin/centers/[id]/offices/route.ts` (+ order + [linkId])
- `apps/web/src/app/api/admin/services/[id]/activities/route.ts` (+ order + [linkId])
- `apps/web/src/app/api/admin/centers/[id]/activities/route.ts` — picker (read-only).
- `apps/web/src/app/(dashboard)/admin/centers/page.tsx` + `_browser-schema.tsx` + `centers-list-client.tsx` + `[id]/page.tsx` + tabs.
- `apps/web/src/app/(dashboard)/admin/services/page.tsx` (+ schema + client + `[id]`).
- `apps/web/src/app/(dashboard)/admin/activities/page.tsx` (+ schema + client + `[id]`).
- `apps/web/messages/en.json` — (MODIFICAR) claves `organization.*` + nav.

**Modificar:**
- `apps/web/prisma/seed.ts` — políticas Casbin `center:*`, `service:*`, `activity:*`.
- `apps/web/src/components/AppShell/nav-config.ts` — 3 entradas en `administration`.

---

## Task 1: Prisma — modelos organizacionales + migración

**Files:**
- Modify: `apps/web/prisma/schema.prisma`

- [ ] **Step 1: Añadir los 6 modelos al final del schema**

```prisma
// ── Modelo organizacional (migración legacy Casper) ───────────────────────────
model center {
  id                      String    @id @default(uuid()) @db.VarChar(50)
  createdAt               DateTime? @default(now()) @map("created_at") @db.Timestamp(0)
  updatedAt               Float     @default(10) @map("updated_at")
  softDelete              Boolean   @default(false) @map("soft_delete")
  status                  Boolean   @default(true)
  code                    String    @unique @db.VarChar(16)
  name                    String    @db.VarChar(200)
  nameTranslations        Json?     @map("name_translations")
  description             String?   @db.Text
  descriptionTranslations Json?     @map("description_translations")
  icon                    String?   @db.VarChar(100)
  color                   String?   @db.VarChar(9)

  services center_service[]
  offices  office_center[]

  @@index([code])
}

model service {
  id                      String    @id @default(uuid()) @db.VarChar(50)
  createdAt               DateTime? @default(now()) @map("created_at") @db.Timestamp(0)
  updatedAt               Float     @default(10) @map("updated_at")
  softDelete              Boolean   @default(false) @map("soft_delete")
  status                  Boolean   @default(true)
  code                    String    @unique @db.VarChar(16)
  name                    String    @db.VarChar(200)
  nameTranslations        Json?     @map("name_translations")
  description             String?   @db.Text
  descriptionTranslations Json?     @map("description_translations")
  icon                    String?   @db.VarChar(100)
  color                   String?   @db.VarChar(9)

  centers    center_service[]
  activities service_activity[]

  @@index([code])
}

model activity {
  id                      String    @id @default(uuid()) @db.VarChar(50)
  createdAt               DateTime? @default(now()) @map("created_at") @db.Timestamp(0)
  updatedAt               Float     @default(10) @map("updated_at")
  softDelete              Boolean   @default(false) @map("soft_delete")
  status                  Boolean   @default(true)
  code                    String    @unique @db.VarChar(16)
  name                    String    @db.VarChar(200)
  nameTranslations        Json?     @map("name_translations")
  description             String?   @db.Text
  descriptionTranslations Json?     @map("description_translations")
  icon                    String?   @db.VarChar(100)
  color                   String?   @db.VarChar(9)

  services service_activity[]

  @@index([code])
}

model center_service {
  id         String    @id @default(uuid()) @db.VarChar(50)
  createdAt  DateTime? @default(now()) @map("created_at") @db.Timestamp(0)
  updatedAt  Float     @default(10) @map("updated_at")
  softDelete Boolean   @default(false) @map("soft_delete")
  status     Boolean   @default(true)
  centerId   String    @map("center_id") @db.VarChar(50)
  serviceId  String    @map("service_id") @db.VarChar(50)
  sortOrder  Int       @default(0) @map("sort_order")

  center  center  @relation(fields: [centerId], references: [id], onDelete: Cascade)
  service service @relation(fields: [serviceId], references: [id], onDelete: Cascade)

  @@unique([centerId, serviceId])
  @@index([centerId])
  @@index([serviceId])
}

model service_activity {
  id         String    @id @default(uuid()) @db.VarChar(50)
  createdAt  DateTime? @default(now()) @map("created_at") @db.Timestamp(0)
  updatedAt  Float     @default(10) @map("updated_at")
  softDelete Boolean   @default(false) @map("soft_delete")
  status     Boolean   @default(true)
  serviceId  String    @map("service_id") @db.VarChar(50)
  activityId String    @map("activity_id") @db.VarChar(50)
  sortOrder  Int       @default(0) @map("sort_order")

  service  service  @relation(fields: [serviceId], references: [id], onDelete: Cascade)
  activity activity @relation(fields: [activityId], references: [id], onDelete: Cascade)

  @@unique([serviceId, activityId])
  @@index([serviceId])
  @@index([activityId])
}

model office_center {
  id         String    @id @default(uuid()) @db.VarChar(50)
  createdAt  DateTime? @default(now()) @map("created_at") @db.Timestamp(0)
  updatedAt  Float     @default(10) @map("updated_at")
  softDelete Boolean   @default(false) @map("soft_delete")
  status     Boolean   @default(true)
  centerId   String    @map("center_id") @db.VarChar(50)
  officeId   String    @map("office_id") @db.VarChar(50)
  sortOrder  Int       @default(0) @map("sort_order")

  center center @relation(fields: [centerId], references: [id], onDelete: Cascade)
  office office @relation(fields: [officeId], references: [id], onDelete: Restrict)

  @@unique([centerId, officeId])
  @@index([centerId])
  @@index([officeId])
}
```

- [ ] **Step 2: Añadir la back-relation en el modelo `office` existente**

Localiza `model office {` y añade dentro de su bloque de relaciones (junto a `userOffice`, `children`, etc.):

```prisma
  centers office_center[]
```

- [ ] **Step 3: Generar la migración** (sigue el skill `add-prisma-migration`, flujo aditivo)

Run:
```bash
cd /home/abel/tutator-dev/gallium/gallium-10-migracion
pnpm --filter @ga10/web prisma migrate dev --name org_model_centers_services_activities
```
Expected: crea `apps/web/prisma/migrations/<ts>_org_model_centers_services_activities/migration.sql` con `CREATE TABLE` para las 6 tablas (ningún DROP). Prisma Client regenerado.

- [ ] **Step 4: Verificar que el cliente compila**

Run:
```bash
cd /home/abel/tutator-dev/gallium/gallium-10-migracion && pnpm --filter @ga10/web typecheck
```
Expected: sin errores de tipos sobre `prisma.center`, `prisma.service`, etc.

- [ ] **Step 5: Commit**

```bash
git add apps/web/prisma/schema.prisma apps/web/prisma/migrations
git commit -m "feat(org): modelos Prisma center/service/activity + joins"
```

---

## Task 2: Zod schemas (validación)

**Files:**
- Create: `apps/web/src/server/http/schemas/organization.ts`

- [ ] **Step 1: Crear el archivo de schemas**

```typescript
import { z } from 'zod';

/** Código inmutable: 2–16 chars, empieza por mayúscula, luego A-Z/0-9/guion. */
export const ORG_CODE_REGEX = /^[A-Z][A-Z0-9-]{1,15}$/;

const i18nMap = z.record(z.string().min(1).max(2000)).optional().nullable();

const orgBaseFields = {
  name: z.string().min(1).max(200),
  nameTranslations: i18nMap,
  description: z.string().max(20000).optional().nullable(),
  descriptionTranslations: i18nMap,
  icon: z.string().max(100).optional().nullable(),
  color: z.string().regex(/^#([0-9A-Fa-f]{6}|[0-9A-Fa-f]{8})$/, 'hex color').optional().nullable(),
};

export const orgCreateSchema = z
  .object({
    code: z.string().regex(ORG_CODE_REGEX, '2-16 chars, A-Z 0-9 dash, starts with letter'),
    ...orgBaseFields,
  })
  .strict();

// code intencionalmente NO actualizable (inmutable).
export const orgUpdateSchema = z
  .object({
    status: z.boolean().optional(),
    name: z.string().min(1).max(200).optional(),
    nameTranslations: i18nMap,
    description: z.string().max(20000).optional().nullable(),
    descriptionTranslations: i18nMap,
    icon: z.string().max(100).optional().nullable(),
    color: z.string().regex(/^#([0-9A-Fa-f]{6}|[0-9A-Fa-f]{8})$/, 'hex color').optional().nullable(),
  })
  .strict();

export const orgListQuerySchema = z.object({
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(200).default(50),
  search: z.string().max(100).optional(),
});

// ── Joins ─────────────────────────────────────────────────────────────────────
export const linkAttachSchema = z.object({ targetId: z.string().min(1).max(50) }).strict();

export const linkReorderSchema = z
  .object({
    items: z.array(z.object({ id: z.string().min(1).max(50), sortOrder: z.number().int().min(0) })).min(1).max(500),
  })
  .strict();

export const linkToggleSchema = z.object({ enabled: z.boolean() }).strict();

export type OrgCreateInput = z.infer<typeof orgCreateSchema>;
export type OrgUpdateInput = z.infer<typeof orgUpdateSchema>;
export type OrgListQuery = z.infer<typeof orgListQuerySchema>;
export type LinkReorderInput = z.infer<typeof linkReorderSchema>;
```

- [ ] **Step 2: Typecheck + commit**

Run: `cd /home/abel/tutator-dev/gallium/gallium-10-migracion && pnpm --filter @ga10/web typecheck`
```bash
git add apps/web/src/server/http/schemas/organization.ts
git commit -m "feat(org): zod schemas para entidades organizacionales"
```

---

## Task 3: Repositorio `center`

**Files:**
- Create: `apps/web/src/server/repositories/center.repository.ts`

- [ ] **Step 1: Crear el repositorio** (patrón `office.repository`: funciones que reciben `tx` primero)

```typescript
import type { Prisma, PrismaClient } from '@prisma/client';

type Tx = PrismaClient | Prisma.TransactionClient;

export type CenterRow = Prisma.centerGetPayload<{}>;

export interface CenterListParams {
  cursor?: string;
  limit: number;
  search?: string;
}

const nowEpoch = () => Math.floor(Date.now() / 1000);

export function checkCodeExists(tx: Tx, code: string): Promise<boolean> {
  return tx.center.findUnique({ where: { code }, select: { id: true } }).then((r) => r !== null);
}

export function findById(tx: Tx, id: string): Promise<CenterRow | null> {
  return tx.center.findFirst({ where: { id, softDelete: false } });
}

export function findByCode(tx: Tx, code: string): Promise<CenterRow | null> {
  return tx.center.findFirst({ where: { code, softDelete: false } });
}

export async function list(tx: Tx, params: CenterListParams): Promise<{ rows: CenterRow[]; nextCursor?: string; total: number }> {
  const where: Prisma.centerWhereInput = {
    softDelete: false,
    ...(params.search ? { OR: [{ code: { contains: params.search } }, { name: { contains: params.search } }] } : {}),
  };
  const [rows, total] = await Promise.all([
    tx.center.findMany({
      where,
      orderBy: { name: 'asc' },
      take: params.limit + 1,
      ...(params.cursor ? { cursor: { id: params.cursor }, skip: 1 } : {}),
    }),
    tx.center.count({ where }),
  ]);
  let nextCursor: string | undefined;
  if (rows.length > params.limit) nextCursor = rows.pop()!.id;
  return { rows, nextCursor, total };
}

export function create(tx: Tx, data: Prisma.centerCreateInput): Promise<CenterRow> {
  return tx.center.create({ data: { ...data, updatedAt: nowEpoch() } });
}

export function update(tx: Tx, id: string, data: Prisma.centerUpdateInput): Promise<CenterRow> {
  return tx.center.update({ where: { id }, data: { ...data, updatedAt: nowEpoch() } });
}

export function softDelete(tx: Tx, id: string): Promise<CenterRow> {
  return tx.center.update({ where: { id }, data: { softDelete: true, status: false, updatedAt: nowEpoch() } });
}

export async function summary(tx: Tx, id: string): Promise<{ services: number; offices: number }> {
  const [services, offices] = await Promise.all([
    tx.center_service.count({ where: { centerId: id, softDelete: false, status: true } }),
    tx.office_center.count({ where: { centerId: id, softDelete: false, status: true } }),
  ]);
  return { services, offices };
}
```

- [ ] **Step 2: Typecheck**

Run: `cd /home/abel/tutator-dev/gallium/gallium-10-migracion && pnpm --filter @ga10/web typecheck`
Expected: PASS.

- [ ] **Step 3: Commit**

```bash
git add apps/web/src/server/repositories/center.repository.ts
git commit -m "feat(org): center repository"
```

---

## Task 4: Servicio `center` (TDD)

**Files:**
- Test: `apps/web/src/server/services/center.service.test.ts`
- Create: `apps/web/src/server/services/center.service.ts`

- [ ] **Step 1: Escribir el test que falla** (patrón `office.service.test.ts`: mock repo + acl)

```typescript
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as acl from '../auth/acl';
import * as repo from '../repositories/center.repository';

vi.mock('../auth/acl', () => ({ enforce: vi.fn() }));
vi.mock('../repositories/center.repository', () => ({
  checkCodeExists: vi.fn(),
  findById: vi.fn(),
  findByCode: vi.fn(),
  list: vi.fn(),
  create: vi.fn(),
  update: vi.fn(),
  softDelete: vi.fn(),
  summary: vi.fn(),
}));

import {
  createCenterService,
  updateCenterService,
  getCenterService,
  deleteCenterService,
} from './center.service';
import { ConflictError, ForbiddenError, NotFoundError } from '../http/errors';

const ctx = {
  requestId: 'r1', ip: '127.0.0.1', prisma: {} as never, prismaReplica: null,
  redis: {} as never, qc: {} as never, logger: { info: vi.fn(), error: vi.fn() } as never,
  user: { id: 'u1', email: 'a@b.com', roles: ['admin'], officeIds: ['o1'] },
};

const fakeCenter = { id: 'c1', code: 'HQ', name: 'HQ', softDelete: false, status: true } as repo.CenterRow;

beforeEach(() => {
  vi.mocked(acl.enforce).mockReset().mockResolvedValue(true);
  for (const fn of Object.values(repo)) if (typeof fn === 'function') vi.mocked(fn as ReturnType<typeof vi.fn>).mockReset();
});

describe('center.service — create', () => {
  it('throws ForbiddenError when write denied', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(createCenterService(ctx, { code: 'HQ', name: 'HQ' })).rejects.toBeInstanceOf(ForbiddenError);
  });

  it('throws ConflictError when code exists', async () => {
    vi.mocked(repo.checkCodeExists).mockResolvedValue(true);
    await expect(createCenterService(ctx, { code: 'HQ', name: 'HQ' })).rejects.toBeInstanceOf(ConflictError);
  });

  it('creates when permitted and code free', async () => {
    vi.mocked(repo.checkCodeExists).mockResolvedValue(false);
    vi.mocked(repo.create).mockResolvedValue(fakeCenter);
    await expect(createCenterService(ctx, { code: 'HQ', name: 'HQ' })).resolves.toMatchObject({ id: 'c1' });
  });
});

describe('center.service — update/get/delete', () => {
  it('update throws NotFound when missing', async () => {
    vi.mocked(repo.findById).mockResolvedValue(null);
    await expect(updateCenterService(ctx, 'x', { name: 'N' })).rejects.toBeInstanceOf(NotFoundError);
  });
  it('get returns row', async () => {
    vi.mocked(repo.findById).mockResolvedValue(fakeCenter);
    await expect(getCenterService(ctx, 'c1')).resolves.toMatchObject({ code: 'HQ' });
  });
  it('delete soft-deletes when found', async () => {
    vi.mocked(repo.findById).mockResolvedValue(fakeCenter);
    vi.mocked(repo.softDelete).mockResolvedValue({ ...fakeCenter, softDelete: true });
    await deleteCenterService(ctx, 'c1');
    expect(repo.softDelete).toHaveBeenCalledWith(ctx.prisma, 'c1');
  });
});
```

- [ ] **Step 2: Ejecutar el test y verificar que falla**

Run: `cd /home/abel/tutator-dev/gallium/gallium-10-migracion/apps/web && pnpm test -- center.service.test.ts`
Expected: FAIL — `Cannot find module './center.service'`.

- [ ] **Step 3: Implementar el servicio** (estilo funcional `office.service`)

```typescript
import type { RequestContext } from '../http/context';
import { ConflictError, ForbiddenError, NotFoundError } from '../http/errors';
import { enforce } from '../auth/acl';
import type { OrgCreateInput, OrgUpdateInput } from '../http/schemas/organization';
import * as repo from '../repositories/center.repository';

export type { CenterRow } from '../repositories/center.repository';

async function requireWrite(ctx: RequestContext): Promise<void> {
  if (!ctx.user) throw new ForbiddenError();
  if (await enforce(ctx.user.roles, 'center:*', 'write')) return;
  throw new ForbiddenError('center_write_denied');
}
async function requireRead(ctx: RequestContext): Promise<void> {
  if (!ctx.user) throw new ForbiddenError();
  if (await enforce(ctx.user.roles, 'center:*', 'read')) return;
  throw new ForbiddenError('center_read_denied');
}

export async function listCentersService(ctx: RequestContext, params: { cursor?: string; limit: number; search?: string }) {
  await requireRead(ctx);
  return repo.list(ctx.prisma, params);
}

export async function getCenterService(ctx: RequestContext, id: string) {
  await requireRead(ctx);
  const row = await repo.findById(ctx.prisma, id);
  if (!row) throw new NotFoundError('center_not_found');
  return row;
}

export async function createCenterService(ctx: RequestContext, input: OrgCreateInput) {
  await requireWrite(ctx);
  if (await repo.checkCodeExists(ctx.prisma, input.code)) throw new ConflictError('code_taken');
  return repo.create(ctx.prisma, input as never);
}

export async function updateCenterService(ctx: RequestContext, id: string, input: OrgUpdateInput) {
  await requireWrite(ctx);
  const existing = await repo.findById(ctx.prisma, id);
  if (!existing) throw new NotFoundError('center_not_found');
  return repo.update(ctx.prisma, id, input as never);
}

export async function deleteCenterService(ctx: RequestContext, id: string) {
  await requireWrite(ctx);
  const existing = await repo.findById(ctx.prisma, id);
  if (!existing) throw new NotFoundError('center_not_found');
  await repo.softDelete(ctx.prisma, id);
}
```

- [ ] **Step 4: Ejecutar el test y verificar que pasa**

Run: `cd /home/abel/tutator-dev/gallium/gallium-10-migracion/apps/web && pnpm test -- center.service.test.ts`
Expected: PASS (todos los casos).

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/server/services/center.service.ts apps/web/src/server/services/center.service.test.ts
git commit -m "feat(org): center service + tests"
```

---

## Task 5: Route Handlers `center`

**Files:**
- Create: `apps/web/src/app/api/admin/centers/route.ts`
- Create: `apps/web/src/app/api/admin/centers/[id]/route.ts`

- [ ] **Step 1: `route.ts` (list + create)** (patrón `offices/route.ts`)

```typescript
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { orgCreateSchema, orgListQuerySchema } from '@/server/http/schemas/organization';
import { createCenterService, listCentersService } from '@/server/services/center.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth(async ({ req, ctx }) => {
  const query = orgListQuerySchema.parse(Object.fromEntries(req.nextUrl.searchParams));
  return json(await listCentersService(ctx, query));
});

export const POST = withAuth(async ({ req, ctx }) => {
  const raw = await req.json().catch(() => { throw new ValidationError('invalid_json'); });
  const input = orgCreateSchema.parse(raw);
  return json(await createCenterService(ctx, input), 201);
});
```

- [ ] **Step 2: `[id]/route.ts` (get + update + delete)**

```typescript
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { orgUpdateSchema } from '@/server/http/schemas/organization';
import { deleteCenterService, getCenterService, updateCenterService } from '@/server/services/center.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth<{ id: string }>(async ({ ctx, params }) => json(await getCenterService(ctx, params.id)));

export const PUT = withAuth<{ id: string }>(async ({ req, ctx, params }) => {
  const raw = await req.json().catch(() => { throw new ValidationError('invalid_json'); });
  const input = orgUpdateSchema.parse(raw);
  return json(await updateCenterService(ctx, params.id, input));
});

export const DELETE = withAuth<{ id: string }>(async ({ ctx, params }) => {
  await deleteCenterService(ctx, params.id);
  return json({ ok: true });
});
```

- [ ] **Step 3: Typecheck + commit**

Run: `cd /home/abel/tutator-dev/gallium/gallium-10-migracion && pnpm --filter @ga10/web typecheck`
```bash
git add apps/web/src/app/api/admin/centers
git commit -m "feat(org): center route handlers"
```

---

## Task 6: Servicios + repos + rutas para `service` y `activity`

> Estructura **idéntica** a center (Tasks 3–5), salvo el nombre de entidad y, para `service`, el `summary` cuenta `centers` (`center_service`) + `activities` (`service_activity`); para `activity` el `summary` cuenta `services` (`service_activity`). `service`/`activity` no tienen `office_center`.

- [ ] **Step 1: `service.repository.ts`** — copia de `center.repository.ts` con estos reemplazos: `center`→`service`, `CenterRow`→`ServiceRow`, `Prisma.centerGetPayload`→`Prisma.serviceGetPayload`, `tx.center`→`tx.service`. `summary`:

```typescript
export async function summary(tx: Tx, id: string): Promise<{ centers: number; activities: number }> {
  const [centers, activities] = await Promise.all([
    tx.center_service.count({ where: { serviceId: id, softDelete: false, status: true } }),
    tx.service_activity.count({ where: { serviceId: id, softDelete: false, status: true } }),
  ]);
  return { centers, activities };
}
```

- [ ] **Step 2: `activity.repository.ts`** — copia con `center`→`activity`, `tx.center`→`tx.activity`. `summary`:

```typescript
export async function summary(tx: Tx, id: string): Promise<{ services: number }> {
  const services = await tx.service_activity.count({ where: { activityId: id, softDelete: false, status: true } });
  return { services };
}
```

- [ ] **Step 3: `service.service.ts` + `service.service.test.ts`** — copia de center con `center`→`service` y ACL `service:*`. Reusa los mismos casos de test (create forbidden/conflict/ok, update notfound, get, delete).

- [ ] **Step 4: `activity.service.ts` + `activity.service.test.ts`** — copia con `activity:*`.

- [ ] **Step 5: Rutas `api/admin/services/{route,[id]/route}.ts` y `api/admin/activities/{route,[id]/route}.ts`** — copia de center apuntando a los servicios respectivos.

- [ ] **Step 6: Ejecutar los tests nuevos**

Run: `cd /home/abel/tutator-dev/gallium/gallium-10-migracion/apps/web && pnpm test -- service.service.test.ts activity.service.test.ts`
Expected: PASS.

- [ ] **Step 7: Commit**

```bash
git add apps/web/src/server/repositories/service.repository.ts apps/web/src/server/repositories/activity.repository.ts \
        apps/web/src/server/services/service.service.ts apps/web/src/server/services/service.service.test.ts \
        apps/web/src/server/services/activity.service.ts apps/web/src/server/services/activity.service.test.ts \
        apps/web/src/app/api/admin/services apps/web/src/app/api/admin/activities
git commit -m "feat(org): service + activity verticals (repo/service/routes/tests)"
```

---

## Task 7: Repositorio genérico de vinculaciones (`org-link`)

**Files:**
- Create: `apps/web/src/server/repositories/org-link.repository.ts`

Modela las 3 join tables con una función parametrizada por nombre de delegado y de FK.

- [ ] **Step 1: Crear el repositorio**

```typescript
import type { Prisma, PrismaClient } from '@prisma/client';

type Tx = PrismaClient | Prisma.TransactionClient;
const nowEpoch = () => Math.floor(Date.now() / 1000);

// delegate: 'center_service' | 'service_activity' | 'office_center'
// parentKey/childKey: nombres de columna FK (ej. 'centerId'/'serviceId')
export interface LinkDef {
  delegate: 'center_service' | 'service_activity' | 'office_center';
  parentKey: 'centerId' | 'serviceId';
  childKey: 'serviceId' | 'activityId' | 'officeId';
}

export async function findExisting(tx: Tx, def: LinkDef, parentId: string, childId: string) {
  return (tx as any)[def.delegate].findFirst({
    where: { [def.parentKey]: parentId, [def.childKey]: childId },
  });
}

export async function nextSortOrder(tx: Tx, def: LinkDef, parentId: string): Promise<number> {
  const agg = await (tx as any)[def.delegate].aggregate({
    where: { [def.parentKey]: parentId },
    _max: { sortOrder: true },
  });
  return (agg._max?.sortOrder ?? -1) + 1;
}

export function reactivate(tx: Tx, def: LinkDef, id: string) {
  return (tx as any)[def.delegate].update({
    where: { id },
    data: { softDelete: false, status: true, updatedAt: nowEpoch() },
  });
}

export function createLink(tx: Tx, def: LinkDef, parentId: string, childId: string, sortOrder: number) {
  return (tx as any)[def.delegate].create({
    data: { [def.parentKey]: parentId, [def.childKey]: childId, sortOrder, status: true, softDelete: false },
  });
}

export function findByParent(tx: Tx, def: LinkDef, parentId: string) {
  return (tx as any)[def.delegate].findMany({
    where: { [def.parentKey]: parentId, softDelete: false },
    orderBy: { sortOrder: 'asc' },
  });
}

export function toggle(tx: Tx, def: LinkDef, id: string, enabled: boolean) {
  return (tx as any)[def.delegate].update({
    where: { id },
    data: { softDelete: !enabled, status: enabled, updatedAt: nowEpoch() },
  });
}

export function reorder(tx: Tx, def: LinkDef, items: Array<{ id: string; sortOrder: number }>) {
  return tx.$transaction(
    items.map((it) =>
      (tx as any)[def.delegate].update({ where: { id: it.id }, data: { sortOrder: it.sortOrder, updatedAt: nowEpoch() } }),
    ),
  );
}
```

> Nota: el `as any` sobre el delegado dinámico es la única excepción de tipos; documentar con `// AI: any allowed because delegate name is dynamic across 3 join tables` (regla CLAUDE: no `any` sin justificación).

- [ ] **Step 2: Typecheck + commit**

Run: `cd /home/abel/tutator-dev/gallium/gallium-10-migracion && pnpm --filter @ga10/web typecheck`
```bash
git add apps/web/src/server/repositories/org-link.repository.ts
git commit -m "feat(org): generic org-link repository"
```

---

## Task 8: Servicio de vinculaciones (`org-link`) (TDD)

**Files:**
- Test: `apps/web/src/server/services/org-link.service.test.ts`
- Create: `apps/web/src/server/services/org-link.service.ts`

Implementa la regla **attach idempotente con undelete** y la regla **leaf-office** para `office_center`.

- [ ] **Step 1: Escribir el test que falla**

```typescript
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as acl from '../auth/acl';
import * as repo from '../repositories/org-link.repository';

vi.mock('../auth/acl', () => ({ enforce: vi.fn() }));
vi.mock('../repositories/org-link.repository', () => ({
  findExisting: vi.fn(), nextSortOrder: vi.fn(), reactivate: vi.fn(),
  createLink: vi.fn(), findByParent: vi.fn(), toggle: vi.fn(), reorder: vi.fn(),
}));

import { attachCenterServiceService, listCenterServicesService } from './org-link.service';
import { ConflictError, ForbiddenError } from '../http/errors';

const ctx = {
  requestId: 'r1', ip: '1', prisma: {} as never, prismaReplica: null, redis: {} as never,
  qc: {} as never, logger: { info: vi.fn() } as never,
  user: { id: 'u1', email: 'a@b', roles: ['admin'], officeIds: [] },
};

beforeEach(() => {
  vi.mocked(acl.enforce).mockReset().mockResolvedValue(true);
  for (const fn of Object.values(repo)) if (typeof fn === 'function') vi.mocked(fn as ReturnType<typeof vi.fn>).mockReset();
});

describe('org-link — attach center↔service', () => {
  it('forbidden without write', async () => {
    vi.mocked(acl.enforce).mockResolvedValue(false);
    await expect(attachCenterServiceService(ctx, 'c1', 's1')).rejects.toBeInstanceOf(ForbiddenError);
  });
  it('conflict when active link exists', async () => {
    vi.mocked(repo.findExisting).mockResolvedValue({ id: 'l1', softDelete: false, status: true });
    await expect(attachCenterServiceService(ctx, 'c1', 's1')).rejects.toBeInstanceOf(ConflictError);
  });
  it('reactivates a soft-deleted link', async () => {
    vi.mocked(repo.findExisting).mockResolvedValue({ id: 'l1', softDelete: true, status: false });
    vi.mocked(repo.reactivate).mockResolvedValue({ id: 'l1', softDelete: false, status: true });
    await attachCenterServiceService(ctx, 'c1', 's1');
    expect(repo.reactivate).toHaveBeenCalled();
    expect(repo.createLink).not.toHaveBeenCalled();
  });
  it('creates new link with next sortOrder', async () => {
    vi.mocked(repo.findExisting).mockResolvedValue(null);
    vi.mocked(repo.nextSortOrder).mockResolvedValue(3);
    vi.mocked(repo.createLink).mockResolvedValue({ id: 'l2', sortOrder: 3 });
    await attachCenterServiceService(ctx, 'c1', 's1');
    expect(repo.createLink).toHaveBeenCalledWith(ctx.prisma, expect.anything(), 'c1', 's1', 3);
  });
});
```

- [ ] **Step 2: Ejecutar y ver que falla**

Run: `cd /home/abel/tutator-dev/gallium/gallium-10-migracion/apps/web && pnpm test -- org-link.service.test.ts`
Expected: FAIL — módulo inexistente.

- [ ] **Step 3: Implementar el servicio**

```typescript
import type { RequestContext } from '../http/context';
import { ConflictError, ForbiddenError, NotFoundError, UnprocessableEntityError } from '../http/errors';
import { enforce } from '../auth/acl';
import * as repo from '../repositories/org-link.repository';
import type { LinkDef } from '../repositories/org-link.repository';

const CENTER_SERVICE: LinkDef = { delegate: 'center_service', parentKey: 'centerId', childKey: 'serviceId' };
const SERVICE_ACTIVITY: LinkDef = { delegate: 'service_activity', parentKey: 'serviceId', childKey: 'activityId' };
const OFFICE_CENTER: LinkDef = { delegate: 'office_center', parentKey: 'centerId', childKey: 'officeId' };

async function requireWrite(ctx: RequestContext, resource: string) {
  if (!ctx.user) throw new ForbiddenError();
  if (await enforce(ctx.user.roles, resource, 'write')) return;
  throw new ForbiddenError('org_link_write_denied');
}

async function attach(ctx: RequestContext, def: LinkDef, resource: string, parentId: string, childId: string) {
  await requireWrite(ctx, resource);
  const existing = await repo.findExisting(ctx.prisma, def, parentId, childId);
  if (existing) {
    if (!existing.softDelete && existing.status) throw new ConflictError('link_already_exists');
    return repo.reactivate(ctx.prisma, def, existing.id);
  }
  const sortOrder = await repo.nextSortOrder(ctx.prisma, def, parentId);
  return repo.createLink(ctx.prisma, def, parentId, childId, sortOrder);
}

// center ↔ service
export const attachCenterServiceService = (ctx: RequestContext, centerId: string, serviceId: string) =>
  attach(ctx, CENTER_SERVICE, 'center:*', centerId, serviceId);
export const listCenterServicesService = async (ctx: RequestContext, centerId: string) => {
  if (!ctx.user || !(await enforce(ctx.user.roles, 'center:*', 'read'))) throw new ForbiddenError();
  return repo.findByParent(ctx.prisma, CENTER_SERVICE, centerId);
};
export const toggleCenterServiceService = async (ctx: RequestContext, linkId: string, enabled: boolean) => {
  await requireWrite(ctx, 'center:*');
  return repo.toggle(ctx.prisma, CENTER_SERVICE, linkId, enabled);
};
export const reorderCenterServicesService = async (ctx: RequestContext, items: Array<{ id: string; sortOrder: number }>) => {
  await requireWrite(ctx, 'center:*');
  return repo.reorder(ctx.prisma, CENTER_SERVICE, items);
};

// service ↔ activity
export const attachServiceActivityService = (ctx: RequestContext, serviceId: string, activityId: string) =>
  attach(ctx, SERVICE_ACTIVITY, 'service:*', serviceId, activityId);
export const listServiceActivitiesService = async (ctx: RequestContext, serviceId: string) => {
  if (!ctx.user || !(await enforce(ctx.user.roles, 'service:*', 'read'))) throw new ForbiddenError();
  return repo.findByParent(ctx.prisma, SERVICE_ACTIVITY, serviceId);
};
export const toggleServiceActivityService = async (ctx: RequestContext, linkId: string, enabled: boolean) => {
  await requireWrite(ctx, 'service:*');
  return repo.toggle(ctx.prisma, SERVICE_ACTIVITY, linkId, enabled);
};
export const reorderServiceActivitiesService = async (ctx: RequestContext, items: Array<{ id: string; sortOrder: number }>) => {
  await requireWrite(ctx, 'service:*');
  return repo.reorder(ctx.prisma, SERVICE_ACTIVITY, items);
};

// office ↔ center (regla leaf-office)
export const attachOfficeCenterService = async (ctx: RequestContext, centerId: string, officeId: string) => {
  await requireWrite(ctx, 'center:*');
  const office = await ctx.prisma.office.findFirst({ where: { id: officeId, softDelete: false }, select: { id: true, typeId: true } });
  if (!office) throw new NotFoundError('office_not_found');
  // Solo oficinas hoja pueden alojar centros (no contenedores/hub).
  // TODO al ejecutar: confirmar el valor leaf real del enum OfficeType en schema.prisma.
  if (!isLeafOfficeType(office.typeId)) throw new UnprocessableEntityError('office_must_be_leaf');
  return attach(ctx, OFFICE_CENTER, 'center:*', centerId, officeId);
};
export const listOfficeCentersService = async (ctx: RequestContext, centerId: string) => {
  if (!ctx.user || !(await enforce(ctx.user.roles, 'center:*', 'read'))) throw new ForbiddenError();
  return repo.findByParent(ctx.prisma, OFFICE_CENTER, centerId);
};

// Helper: ajustar al enum real (ej. OfficeType.CLINIC / leaf). Verificar en schema.
function isLeafOfficeType(typeId: unknown): boolean {
  // Las oficinas hoja son las que NO tienen hijos por tipo; el enum define HQ/REGIONAL como hub.
  // Mapear los tipos hub conocidos y rechazarlos; aceptar el resto.
  const HUB_TYPES = new Set(['HQ', 'REGIONAL_OFFICE']);
  return typeId != null && !HUB_TYPES.has(String(typeId));
}
```

> **Nota de ejecución:** `UnprocessableEntityError` debe existir en `../http/errors`. Verificar; si no existe, usar `BadRequestError('office_must_be_leaf')`. Confirmar también los valores reales del enum `OfficeType` y ajustar `HUB_TYPES`.

- [ ] **Step 4: Ejecutar y ver que pasa**

Run: `cd /home/abel/tutator-dev/gallium/gallium-10-migracion/apps/web && pnpm test -- org-link.service.test.ts`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add apps/web/src/server/services/org-link.service.ts apps/web/src/server/services/org-link.service.test.ts
git commit -m "feat(org): org-link service (attach/undelete/reorder/toggle + leaf-office rule)"
```

---

## Task 9: Route Handlers de vinculaciones

**Files:**
- Create: `apps/web/src/app/api/admin/centers/[id]/services/route.ts` (GET list + POST attach)
- Create: `apps/web/src/app/api/admin/centers/[id]/services/order/route.ts` (PUT reorder)
- Create: `apps/web/src/app/api/admin/centers/[id]/services/[linkId]/route.ts` (PATCH toggle / DELETE)
- Create: análogos para `centers/[id]/offices/*` y `services/[id]/activities/*`

- [ ] **Step 1: `centers/[id]/services/route.ts`**

```typescript
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { linkAttachSchema } from '@/server/http/schemas/organization';
import { attachCenterServiceService, listCenterServicesService } from '@/server/services/org-link.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth<{ id: string }>(async ({ ctx, params }) => json(await listCenterServicesService(ctx, params.id)));

export const POST = withAuth<{ id: string }>(async ({ req, ctx, params }) => {
  const raw = await req.json().catch(() => { throw new ValidationError('invalid_json'); });
  const { targetId } = linkAttachSchema.parse(raw);
  return json(await attachCenterServiceService(ctx, params.id, targetId), 201);
});
```

- [ ] **Step 2: `centers/[id]/services/order/route.ts`**

```typescript
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { linkReorderSchema } from '@/server/http/schemas/organization';
import { reorderCenterServicesService } from '@/server/services/org-link.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const PUT = withAuth<{ id: string }>(async ({ req, ctx }) => {
  const raw = await req.json().catch(() => { throw new ValidationError('invalid_json'); });
  const { items } = linkReorderSchema.parse(raw);
  await reorderCenterServicesService(ctx, items);
  return json({ ok: true, count: items.length });
});
```

- [ ] **Step 3: `centers/[id]/services/[linkId]/route.ts`**

```typescript
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { linkToggleSchema } from '@/server/http/schemas/organization';
import { toggleCenterServiceService } from '@/server/services/org-link.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const PATCH = withAuth<{ id: string; linkId: string }>(async ({ req, ctx, params }) => {
  const raw = await req.json().catch(() => { throw new ValidationError('invalid_json'); });
  const { enabled } = linkToggleSchema.parse(raw);
  return json(await toggleCenterServiceService(ctx, params.linkId, enabled));
});

export const DELETE = withAuth<{ id: string; linkId: string }>(async ({ ctx, params }) => {
  await toggleCenterServiceService(ctx, params.linkId, false); // detach = soft-delete vía toggle off
  return json({ ok: true });
});
```

- [ ] **Step 4: Replicar para `services/[id]/activities/*`** (usar `attachServiceActivityService`, `listServiceActivitiesService`, `reorderServiceActivitiesService`, `toggleServiceActivityService`) **y `centers/[id]/offices/*`** (usar `attachOfficeCenterService`, `listOfficeCentersService`; toggle/reorder de office_center: añadir `toggleOfficeCenterService`/`reorderOfficeCenterService` en `org-link.service.ts` espejando los de center-service con `OFFICE_CENTER` y `'center:*'`).

- [ ] **Step 5: Typecheck + commit**

Run: `cd /home/abel/tutator-dev/gallium/gallium-10-migracion && pnpm --filter @ga10/web typecheck`
```bash
git add apps/web/src/app/api/admin/centers apps/web/src/app/api/admin/services
git commit -m "feat(org): link route handlers (attach/list/reorder/toggle)"
```

---

## Task 10: Picker "actividades por centro" (TDD)

**Files:**
- Test: `apps/web/src/server/services/org-picker.service.test.ts`
- Create: `apps/web/src/server/services/org-picker.service.ts`
- Create: `apps/web/src/app/api/admin/centers/[id]/activities/route.ts`

Replica el join de 3 niveles (center→service→activity) con dedup por actividad y resolución de label por idioma.

- [ ] **Step 1: Escribir el test que falla**

```typescript
import { beforeEach, describe, expect, it, vi } from 'vitest';
import * as acl from '../auth/acl';
import { activitiesByCenterService } from './org-picker.service';

vi.mock('../auth/acl', () => ({ enforce: vi.fn() }));

function makeCtx(prisma: unknown) {
  return {
    requestId: 'r1', ip: '1', prisma, prismaReplica: null, redis: {} as never,
    qc: {} as never, logger: { info: vi.fn() } as never,
    user: { id: 'u1', email: 'a@b', roles: ['admin'], officeIds: [] },
  } as never;
}

beforeEach(() => vi.mocked(acl.enforce).mockReset().mockResolvedValue(true));

describe('activitiesByCenterService', () => {
  it('dedups activities reachable via multiple services and resolves uiLang label', async () => {
    const prisma = {
      center_service: { findMany: vi.fn().mockResolvedValue([{ serviceId: 's1', sortOrder: 0 }, { serviceId: 's2', sortOrder: 1 }]) },
      service_activity: { findMany: vi.fn().mockResolvedValue([
        { serviceId: 's1', activityId: 'a1', sortOrder: 0 },
        { serviceId: 's2', activityId: 'a1', sortOrder: 5 }, // duplicada
      ]) },
      activity: { findMany: vi.fn().mockResolvedValue([
        { id: 'a1', code: 'ACT1', name: 'Base', nameTranslations: { es: 'Actividad' }, icon: null, color: null },
      ]) },
      service: { findMany: vi.fn().mockResolvedValue([
        { id: 's1', code: 'SVC1', name: 'Svc', nameTranslations: { es: 'Servicio' }, icon: null, color: null },
      ]) },
    };
    const out = await activitiesByCenterService(makeCtx(prisma), 'c1', 'es');
    expect(out).toHaveLength(1);
    expect(out[0]).toMatchObject({ activityId: 'a1', activityLabel: 'Actividad', serviceId: 's1' });
  });

  it('returns [] when center has no services', async () => {
    const prisma = {
      center_service: { findMany: vi.fn().mockResolvedValue([]) },
      service_activity: { findMany: vi.fn() }, activity: { findMany: vi.fn() }, service: { findMany: vi.fn() },
    };
    const out = await activitiesByCenterService(makeCtx(prisma), 'c1', 'es');
    expect(out).toEqual([]);
  });
});
```

- [ ] **Step 2: Ejecutar y ver que falla**

Run: `cd /home/abel/tutator-dev/gallium/gallium-10-migracion/apps/web && pnpm test -- org-picker.service.test.ts`
Expected: FAIL.

- [ ] **Step 3: Implementar**

```typescript
import type { RequestContext } from '../http/context';
import { ForbiddenError } from '../http/errors';
import { enforce } from '../auth/acl';

interface LabeledEntity { name: string; nameTranslations?: Record<string, string> | null; code: string; }
function labelOf(entity: LabeledEntity, uiLang: string): string {
  const tr = entity.nameTranslations ?? {};
  return tr[uiLang] ?? tr['en'] ?? entity.name ?? entity.code ?? '';
}

export interface ActivityByCenterRow {
  activityId: string; activityCode: string; activityLabel: string; activityIcon: string | null; activityColor: string | null;
  serviceId: string; serviceCode: string; serviceLabel: string; sortOrder: number;
}

export async function activitiesByCenterService(ctx: RequestContext, centerId: string, uiLang: string): Promise<ActivityByCenterRow[]> {
  if (!ctx.user || !(await enforce(ctx.user.roles, 'center:*', 'read'))) throw new ForbiddenError();

  const cs = await ctx.prisma.center_service.findMany({
    where: { centerId, softDelete: false, status: true }, orderBy: { sortOrder: 'asc' },
  });
  const serviceIds = cs.map((r) => r.serviceId);
  if (serviceIds.length === 0) return [];

  const sa = await ctx.prisma.service_activity.findMany({
    where: { serviceId: { in: serviceIds }, softDelete: false, status: true }, orderBy: { sortOrder: 'asc' },
  });
  const activityIds = sa.map((r) => r.activityId);
  if (activityIds.length === 0) return [];

  const [activities, services] = await Promise.all([
    ctx.prisma.activity.findMany({ where: { id: { in: activityIds }, softDelete: false, status: true } }),
    ctx.prisma.service.findMany({ where: { id: { in: serviceIds }, softDelete: false, status: true } }),
  ]);
  const activityById = new Map(activities.map((a) => [a.id, a]));
  const serviceById = new Map(services.map((s) => [s.id, s]));

  const seen = new Set<string>();
  const out: ActivityByCenterRow[] = [];
  for (const link of sa) {
    if (seen.has(link.activityId)) continue;
    const a = activityById.get(link.activityId);
    const s = serviceById.get(link.serviceId);
    if (!a || !s) continue;
    seen.add(link.activityId);
    out.push({
      activityId: a.id, activityCode: a.code, activityLabel: labelOf(a, uiLang),
      activityIcon: a.icon ?? null, activityColor: a.color ?? null,
      serviceId: s.id, serviceCode: s.code, serviceLabel: labelOf(s, uiLang),
      sortOrder: link.sortOrder ?? 0,
    });
  }
  out.sort((x, y) => x.sortOrder - y.sortOrder);
  return out;
}
```

- [ ] **Step 4: Ejecutar y ver que pasa**

Run: `cd /home/abel/tutator-dev/gallium/gallium-10-migracion/apps/web && pnpm test -- org-picker.service.test.ts`
Expected: PASS.

- [ ] **Step 5: Route Handler `centers/[id]/activities/route.ts`**

```typescript
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { activitiesByCenterService } from '@/server/services/org-picker.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth<{ id: string }>(async ({ req, ctx, params }) => {
  const uiLang = req.nextUrl.searchParams.get('lang') ?? 'en';
  return json(await activitiesByCenterService(ctx, params.id, uiLang));
});
```

- [ ] **Step 6: Commit**

```bash
git add apps/web/src/server/services/org-picker.service.ts apps/web/src/server/services/org-picker.service.test.ts apps/web/src/app/api/admin/centers/[id]/activities
git commit -m "feat(org): activities-by-center picker (3-level join + dedup)"
```

---

## Task 11: Casbin — políticas de acceso

**Files:**
- Modify: `apps/web/prisma/seed.ts`

- [ ] **Step 1: Añadir políticas al array `CASBIN_POLICIES`**

En el bloque de `role:admin` (junto a `['role:admin', 'office:*', 'write']`):
```typescript
['role:admin', 'center:*', 'admin'],
['role:admin', 'center:*', 'write'],
['role:admin', 'center:*', 'read'],
['role:admin', 'service:*', 'admin'],
['role:admin', 'service:*', 'write'],
['role:admin', 'service:*', 'read'],
['role:admin', 'activity:*', 'admin'],
['role:admin', 'activity:*', 'write'],
['role:admin', 'activity:*', 'read'],
```
En el bloque de `role:editor`:
```typescript
['role:editor', 'center:*', 'read'],
['role:editor', 'service:*', 'read'],
['role:editor', 'activity:*', 'read'],
```

- [ ] **Step 2: Re-seed local**

Run:
```bash
cd /home/abel/tutator-dev/gallium/gallium-10-migracion && pnpm --filter @ga10/web db:seed
```
Expected: seed completa sin error; tabla `casbin_rule` incluye las nuevas filas `center:*`/`service:*`/`activity:*`.

- [ ] **Step 3: Commit**

```bash
git add apps/web/prisma/seed.ts
git commit -m "feat(org): Casbin policies for center/service/activity"
```

---

## Task 12: Navegación

**Files:**
- Modify: `apps/web/src/components/AppShell/nav-config.ts`

- [ ] **Step 1: Añadir 3 entradas en la categoría `administration`** (junto a `link('/admin/offices', ...)`):

```typescript
      link('/admin/centers', 'pi pi-building-columns', 'items.centers'),
      link('/admin/services', 'pi pi-sitemap', 'items.services'),
      link('/admin/activities', 'pi pi-bolt', 'items.activities'),
```

- [ ] **Step 2: Typecheck + commit**

Run: `cd /home/abel/tutator-dev/gallium/gallium-10-migracion && pnpm --filter @ga10/web typecheck`
```bash
git add apps/web/src/components/AppShell/nav-config.ts
git commit -m "feat(org): nav entries for centers/services/activities"
```

---

## Task 13: i18n — claves de traducción

**Files:**
- Modify: `apps/web/messages/en.json`

- [ ] **Step 1: Añadir el namespace `organization` y las claves de nav**

En `apps/web/messages/en.json`, añadir:
```json
"organization": {
  "centers": {
    "title": "Centers",
    "description": "Sites that deliver services, operated by offices.",
    "fields": { "code": "Code", "name": "Name", "description": "Description", "icon": "Icon", "color": "Color", "status": "Active" },
    "actions": { "create": "New center", "edit": "Edit", "delete": "Delete", "attachService": "Add service", "attachOffice": "Add office" },
    "tabs": { "summary": "Summary", "services": "Services", "offices": "Offices" },
    "messages": { "codeTaken": "A center with this code already exists.", "created": "Center created." }
  },
  "services": {
    "title": "Services",
    "description": "National catalog of program services.",
    "fields": { "code": "Code", "name": "Name", "description": "Description", "icon": "Icon", "color": "Color", "status": "Active" },
    "actions": { "create": "New service", "edit": "Edit", "delete": "Delete", "attachActivity": "Add activity" },
    "tabs": { "summary": "Summary", "activities": "Activities", "centers": "Centers" }
  },
  "activities": {
    "title": "Activities",
    "description": "Concrete actions that belong to services.",
    "fields": { "code": "Code", "name": "Name", "description": "Description", "icon": "Icon", "color": "Color", "status": "Active" },
    "actions": { "create": "New activity", "edit": "Edit", "delete": "Delete" }
  }
}
```
Y bajo el namespace `navigation` (donde están `items.offices`, etc.), añadir:
```json
"items": { "centers": "Centers", "services": "Services", "activities": "Activities" }
```
(fusionar dentro del objeto `items` existente, no duplicarlo).

- [ ] **Step 2: Propagar a los demás idiomas**

Run:
```bash
cd /home/abel/tutator-dev/gallium/gallium-10-migracion && pnpm --filter @ga10/web i18n:sync
```
Expected: claves replicadas a `es/fr/pt/ar/de/it` con prefijo `[TODO]`. (Traducir al menos `es` manualmente.)

- [ ] **Step 3: Typecheck (valida claves next-intl) + commit**

Run: `cd /home/abel/tutator-dev/gallium/gallium-10-migracion && pnpm --filter @ga10/web typecheck`
```bash
git add apps/web/messages
git commit -m "feat(org): i18n keys for organization module + nav"
```

---

## Task 14: Páginas de listado (DataBrowser) — centers/services/activities

**Files:**
- Create: `apps/web/src/app/(dashboard)/admin/centers/page.tsx`
- Create: `apps/web/src/app/(dashboard)/admin/centers/_browser-schema.tsx`
- Create: `apps/web/src/app/(dashboard)/admin/centers/centers-list-client.tsx`
- (Análogos para services y activities.)

- [ ] **Step 1: `_browser-schema.tsx`** (columnas; sigue `beneficiaries/_browser-schema.tsx`, helpers `textCol`)

```tsx
import { textCol } from '@/app/(dashboard)/_databrowser/columns';
import type { ColumnDef } from '@/components/DataBrowser/types';
import type { CenterRow } from '@/server/services/center.service';

export function buildCenterColumns(): ColumnDef<CenterRow>[] {
  return [
    textCol<CenterRow>({ field: 'code', header: 'Code', sortable: true }),
    textCol<CenterRow>({ field: 'name', header: 'Name', sortable: true }),
    textCol<CenterRow>({ field: 'icon', header: 'Icon' }),
  ];
}
```
> Verificar al ejecutar la ruta de import real de los column-helpers (`textCol`) y `ColumnDef` mirando `beneficiaries/_browser-schema.tsx`; ajustar imports a las rutas reales.

- [ ] **Step 2: `centers-list-client.tsx`** (cliente con `DataBrowser` + `createListFetcher`)

```tsx
'use client';
import { useMemo } from 'react';
import { useRouter } from 'next/navigation';
import { DataBrowser } from '@/components/DataBrowser';
import { createListFetcher } from '@/lib/api/create-list-fetcher';
import { buildCenterColumns } from './_browser-schema';

const fetchCenters = createListFetcher({ path: '/api/admin/centers' });

export function CentersListClient() {
  const router = useRouter();
  const columns = useMemo(() => buildCenterColumns(), []);
  return (
    <DataBrowser
      columns={columns}
      fetchData={fetchCenters}
      onRowClick={(row) => router.push(`/admin/centers/${row.id}`)}
    />
  );
}
```
> Verificar la firma real de `createListFetcher` y de `DataBrowser` (props `fetchData`/`columns`) en un módulo existente (offices/beneficiaries) y ajustar.

- [ ] **Step 3: `page.tsx`** (RSC)

```tsx
import { getTranslations } from 'next-intl/server';
import { CentersListClient } from './centers-list-client';

export const dynamic = 'force-dynamic';

export default async function CentersPage() {
  const t = await getTranslations('organization.centers');
  return (
    <main className="p-6">
      <h1 className="text-2xl font-semibold mb-1">{t('title')}</h1>
      <p className="text-sm opacity-70 mb-4">{t('description')}</p>
      <CentersListClient />
    </main>
  );
}
```

- [ ] **Step 4: Replicar para services y activities** (mismo patrón, namespace `organization.services` / `organization.activities`, paths `/api/admin/services` y `/api/admin/activities`).

- [ ] **Step 5: Verificar build + arranque**

Run:
```bash
cd /home/abel/tutator-dev/gallium/gallium-10-migracion && pnpm --filter @ga10/web build
```
Expected: build OK; rutas `/admin/centers`, `/admin/services`, `/admin/activities` presentes.

- [ ] **Step 6: Commit**

```bash
git add apps/web/src/app/\(dashboard\)/admin/centers apps/web/src/app/\(dashboard\)/admin/services apps/web/src/app/\(dashboard\)/admin/activities
git commit -m "feat(org): list pages (DataBrowser) for centers/services/activities"
```

---

## Task 15: Detalle con pestañas (admin tabbed: vinculaciones)

**Files:**
- Create: `apps/web/src/app/(dashboard)/admin/centers/[id]/page.tsx` + componentes de pestañas (Summary / Services / Offices)
- Create: `apps/web/src/app/(dashboard)/admin/services/[id]/page.tsx` (Summary / Activities / Centers)
- Create: `apps/web/src/app/(dashboard)/admin/activities/[id]/page.tsx` (Summary)

- [ ] **Step 1: `centers/[id]/page.tsx`** (RSC carga el centro; cliente renderiza pestañas)

```tsx
import { notFound } from 'next/navigation';
import { getTranslations } from 'next-intl/server';
import { getRequestContext } from '@/server/http/context';
import { getCenterService } from '@/server/services/center.service';
import { CenterDetailTabs } from './center-detail-tabs';

export const dynamic = 'force-dynamic';

export default async function CenterDetailPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const t = await getTranslations('organization.centers');
  const ctx = await getRequestContext();
  const center = await getCenterService(ctx, id).catch(() => null);
  if (!center) notFound();
  return (
    <main className="p-6">
      <h1 className="text-2xl font-semibold mb-4">{center.name} <span className="opacity-50 text-base">({center.code})</span></h1>
      <CenterDetailTabs centerId={center.id} labels={{ summary: t('tabs.summary'), services: t('tabs.services'), offices: t('tabs.offices') }} />
    </main>
  );
}
```
> Verificar el nombre real del helper de contexto en RSC (`getRequestContext`) mirando una página de detalle existente (p. ej. `beneficiaries/[id]/page.tsx`); puede llamarse distinto. Ajustar.

- [ ] **Step 2: `center-detail-tabs.tsx`** (cliente; pestaña Services lista `center_service`, permite attach/reorder/toggle vía los endpoints de Task 9; pestaña Offices igual con `office_center`). Reusar el componente Tab del proyecto (mirar `beneficiaries/[id]/tabs`). Las acciones llaman:
  - `GET /api/admin/centers/[id]/services`
  - `POST /api/admin/centers/[id]/services` `{ targetId }`
  - `PUT /api/admin/centers/[id]/services/order` `{ items }`
  - `PATCH /api/admin/centers/[id]/services/[linkId]` `{ enabled }`
  - (offices: rutas equivalentes).

- [ ] **Step 3: `services/[id]/page.tsx`** (pestañas Summary/Activities/Centers; Activities usa `service_activity` endpoints) y **`activities/[id]/page.tsx`** (solo Summary read-only).

- [ ] **Step 4: Verificar build + commit**

Run: `cd /home/abel/tutator-dev/gallium/gallium-10-migracion && pnpm --filter @ga10/web build`
```bash
git add apps/web/src/app/\(dashboard\)/admin/centers apps/web/src/app/\(dashboard\)/admin/services apps/web/src/app/\(dashboard\)/admin/activities
git commit -m "feat(org): detail pages with link-management tabs"
```

---

## Task 16: (Follow-up) Caché de cliente + invalidación WS del picker

> Pendiente hasta que el patrón `catalog:changed` (rama `feat/catalog-client-cache-ws`) llegue a `dev`. Cuando esté:
- [ ] Declarar un evento WS `org:changed` en `packages/shared/src/types/ws-events.ts` (skill `add-websocket-event`).
- [ ] Emitir desde `center.service`/`service.service`/`activity.service`/`org-link.service` en create/update/delete/attach/toggle/reorder vía `hub.emit('broadcast', 'org:changed', { entity })`.
- [ ] En el cliente, invalidar el caché del picker `activitiesByCenter` al recibir `org:changed`.

---

## Verificación final del bloque

- [ ] **Tests unitarios verdes**: `cd apps/web && pnpm test -- center.service.test.ts service.service.test.ts activity.service.test.ts org-link.service.test.ts org-picker.service.test.ts`
- [ ] **Typecheck**: `pnpm --filter @ga10/web typecheck`
- [ ] **Build**: `pnpm --filter @ga10/web build`
- [ ] **Orquestación** (si aplica al añadir módulos): `pnpm orchestration:generate`
- [ ] **Smoke manual**: crear un centro, un servicio y una actividad; vincular service↔center y activity↔service; abrir el picker `/api/admin/centers/[id]/activities?lang=es` y confirmar que devuelve la actividad con label resuelto.

---

## Self-Review (cubierto)

- **Spec coverage:** ítem 1 (catálogos) → Tasks 1–6, 14–15; ítem 2 (joins con orden/estado/undelete) → Tasks 7–9, 15; ítem 3 (picker) → Task 10. Casbin/nav/i18n → Tasks 11–13.
- **Puntos a confirmar en ejecución (marcados inline):** rutas reales de import de column-helpers/`DataBrowser`/`createListFetcher`; nombre del helper de contexto RSC; existencia de `UnprocessableEntityError`; valores reales del enum `OfficeType` para la regla leaf-office; firma exacta de `createListService` si se prefiere usarlo en el endpoint de lista en vez del `repo.list` manual.
- **Consistencia de tipos:** `CenterRow`/`ServiceRow`/`ActivityRow` exportados desde sus repos; `LinkDef` compartido; nombres de funciones de servicio usados igual en rutas y tests.
