// Dashboard data access. Pure functions taking a PrismaClient (or tx) first.
// Returns DashboardDTO (config/layout are Json columns parsed to typed shapes);
// business logic + auto-provisioning live in dashboard.service.ts.
//
// The dashboard model is user-owned (by `userId`), not office-scoped. Every
// read/write that targets a single row filters by `{ id, userId }` so a user
// can only ever touch their own dashboards — that ownership filter is the IDOR
// guard the service relies on.
import { randomUUID } from 'node:crypto';
import type { Prisma, PrismaClient } from '@prisma/client';
import {
  dashboardConfigSchema,
  dashboardLayoutSchema,
  type DashboardConfig,
  type DashboardDTO,
  type DashboardLayout,
} from '@ga10/shared';

type Db = PrismaClient | Prisma.TransactionClient;

const SELECT = {
  id: true,
  userId: true,
  name: true,
  icon: true,
  isDefault: true,
  sortOrder: true,
  config: true,
  layout: true,
  createdAt: true,
  updatedAt: true,
} as const;

type DashboardRow = Prisma.dashboardGetPayload<{ select: typeof SELECT }>;

// Safe fallback when a row's `config` JSON predates the current schema (e.g.
// a legacy seed) and can't be parsed — mirrors the service's DEFAULT_CONFIG.
const FALLBACK_CONFIG: DashboardConfig = { columns: 3, density: 'comfortable' };

// `config`/`layout` are `Json` columns — Prisma types them as `JsonValue`.
// New rows are minted by the service and validated by Zod at the route
// boundary, but legacy/seed rows can carry an outdated shape (e.g. a
// react-grid-layout `{ columns, rows: [...] }` layout), so we Zod-parse on read
// and fall back to safe defaults instead of casting blindly — a single stale
// row must not crash the whole dashboard (`layout.map` on a non-array threw).
function toDto(row: DashboardRow): DashboardDTO {
  const config = dashboardConfigSchema.safeParse(row.config);
  const layout = dashboardLayoutSchema.safeParse(row.layout);
  return {
    id: row.id,
    name: row.name,
    icon: row.icon ?? undefined,
    isDefault: row.isDefault,
    sortOrder: row.sortOrder,
    config: config.success ? config.data : FALLBACK_CONFIG,
    layout: layout.success ? (layout.data as DashboardLayout) : [],
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt,
  };
}

function nowMs(): number {
  return Date.now();
}

// ─── Reads ───────────────────────────────────────────────────────────────────

export async function listByUser(db: Db, userId: string): Promise<DashboardDTO[]> {
  const rows = await db.dashboard.findMany({
    where: { userId, softDelete: false },
    select: SELECT,
    orderBy: { sortOrder: 'asc' },
  });
  return rows.map(toDto);
}

export function countByUser(db: Db, userId: string): Promise<number> {
  return db.dashboard.count({ where: { userId, softDelete: false } });
}

// Ownership filter is baked in — the only way to fetch a row is by its own
// owner, so a forged id belonging to another user resolves to null (IDOR guard).
export async function findOwned(
  db: Db,
  userId: string,
  id: string,
): Promise<DashboardDTO | null> {
  const row = await db.dashboard.findFirst({
    where: { id, userId, softDelete: false },
    select: SELECT,
  });
  return row ? toDto(row) : null;
}

// ─── Writes ──────────────────────────────────────────────────────────────────

export interface CreateDashboardInput {
  name: string;
  icon?: string;
  isDefault: boolean;
  sortOrder: number;
  config: DashboardConfig;
  layout: DashboardLayout;
}

export async function create(
  db: Db,
  userId: string,
  input: CreateDashboardInput,
): Promise<DashboardDTO> {
  const row = await db.dashboard.create({
    data: {
      id: randomUUID(),
      userId,
      name: input.name,
      icon: input.icon ?? null,
      isDefault: input.isDefault,
      sortOrder: input.sortOrder,
      config: input.config as unknown as Prisma.InputJsonValue,
      layout: input.layout as unknown as Prisma.InputJsonValue,
      softDelete: false,
      updatedAt: nowMs(),
    },
    select: SELECT,
  });
  return toDto(row);
}

export interface PatchDashboardInput {
  name?: string;
  icon?: string;
  config?: DashboardConfig;
  layout?: DashboardLayout;
}

// Ownership-scoped update. Uses updateMany on `{ id, userId }` so a row owned
// by another user is never touched (count 0). Returns the refreshed DTO or null
// when nothing matched (missing / not owned).
export async function patch(
  db: Db,
  userId: string,
  id: string,
  input: PatchDashboardInput,
): Promise<DashboardDTO | null> {
  const data: Prisma.dashboardUpdateManyMutationInput = { updatedAt: nowMs() };
  if (input.name !== undefined) data.name = input.name;
  if (input.icon !== undefined) data.icon = input.icon;
  if (input.config !== undefined) {
    data.config = input.config as unknown as Prisma.InputJsonValue;
  }
  if (input.layout !== undefined) {
    data.layout = input.layout as unknown as Prisma.InputJsonValue;
  }
  const res = await db.dashboard.updateMany({
    where: { id, userId, softDelete: false },
    data,
  });
  if (res.count === 0) return null;
  return findOwned(db, userId, id);
}

// Ownership-scoped soft delete. Returns rows affected (1 = deleted, 0 = missing
// / not owned / already deleted).
export async function softDeleteById(
  db: Db,
  userId: string,
  id: string,
): Promise<number> {
  const res = await db.dashboard.updateMany({
    where: { id, userId, softDelete: false },
    data: { softDelete: true, updatedAt: nowMs() },
  });
  return res.count;
}

// Set sortOrder = array index for each owned id, in one transaction. Each
// update is ownership-scoped so foreign ids are silently skipped. Takes a
// PrismaClient (not a tx) because it opens its own `$transaction`.
export async function reorder(
  db: PrismaClient,
  userId: string,
  orderedIds: string[],
): Promise<void> {
  const ts = nowMs();
  await db.$transaction(
    orderedIds.map((id, index) =>
      db.dashboard.updateMany({
        where: { id, userId, softDelete: false },
        data: { sortOrder: index, updatedAt: ts },
      }),
    ),
  );
}

// Deep-copy an owned dashboard: new id, name + " (copy)", isDefault=false, and
// sortOrder appended after the user's current max. Widget instance ids are
// re-minted so the copy's widgets are independent of the source's.
export async function duplicate(
  db: Db,
  userId: string,
  id: string,
): Promise<DashboardDTO | null> {
  const source = await findOwned(db, userId, id);
  if (!source) return null;
  const count = await countByUser(db, userId);
  const layout: DashboardLayout = source.layout.map((w) => ({
    ...w,
    id: randomUUID(),
  }));
  return create(db, userId, {
    name: `${source.name} (copy)`,
    icon: source.icon,
    isDefault: false,
    sortOrder: count,
    config: source.config,
    layout,
  });
}
