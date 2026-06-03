import { Prisma, type PrismaClient, type OfficeType } from '@prisma/client';

const DEFAULT_SELECT = {
  id: true,
  name: true,
  code: true,
  typeId: true,
  icon: true,
  countryCt: true,
  address: true,
  addressStreet: true,
  addressPostalCode: true,
  addressCity: true,
  addressCountry: true,
  regionCt: true,
  cityCt: true,
  gpsCoordinates: true,
  hours: true,
  phone: true,
  notes: true,
  officeDependencyId: true,
  softDelete: true,
  status: true,
  aiMonthlyLimitUsd: true,
  createdAt: true,
} as const;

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

export interface OfficeListParams {
  cursor?: string;
  limit?: number;
  officeIds?: string[];
  search?: string;
}

export async function findAllOffices(
  prisma: PrismaClient,
  opts: { officeIds?: string[] } = {},
): Promise<OfficeRow[]> {
  const where: Record<string, unknown> = { softDelete: false };
  if (opts.officeIds?.length) {
    where.id = { in: opts.officeIds };
  }
  return prisma.office.findMany({
    where,
    select: DEFAULT_SELECT,
    orderBy: [{ name: 'asc' }, { code: 'asc' }],
  }) as Promise<OfficeRow[]>;
}

type OfficeCursorPayload = { name: string; code: string };

function encodeOfficeCursor(row: OfficeRow): string {
  return Buffer.from(JSON.stringify({ name: row.name ?? '', code: row.code })).toString('base64');
}

function decodeOfficeCursor(cursor: string): OfficeCursorPayload | null {
  try {
    return JSON.parse(Buffer.from(cursor, 'base64').toString('utf-8')) as OfficeCursorPayload;
  } catch {
    return null;
  }
}

export async function listOffices(
  prisma: PrismaClient,
  params: OfficeListParams = {},
): Promise<{ rows: OfficeRow[]; nextCursor: string | undefined; total: number }> {
  const limit = Math.min(params.limit ?? 50, 200);
  const baseWhere: Record<string, unknown> = { softDelete: false };
  if (params.officeIds?.length) baseWhere.id = { in: params.officeIds };
  if (params.search) {
    const term = { contains: params.search, mode: 'insensitive' };
    baseWhere.OR = [{ name: term }, { code: term }, { cityCt: term }];
  }

  let queryWhere: Record<string, unknown> = baseWhere;
  if (params.cursor) {
    const decoded = decodeOfficeCursor(params.cursor);
    if (decoded) {
      queryWhere = {
        AND: [
          baseWhere,
          {
            OR: [
              { name: { gt: decoded.name } },
              { name: decoded.name, code: { gt: decoded.code } },
            ],
          },
        ],
      };
    }
  }

  const [rows, total] = await Promise.all([
    prisma.office.findMany({
      where: queryWhere,
      select: DEFAULT_SELECT,
      orderBy: [{ name: 'asc' }, { code: 'asc' }],
      take: limit + 1,
    }) as Promise<OfficeRow[]>,
    prisma.office.count({ where: baseWhere }),
  ]);

  const hasMore = rows.length > limit;
  if (hasMore) rows.pop();
  const lastRow = rows[rows.length - 1];
  const nextCursor = hasMore && lastRow ? encodeOfficeCursor(lastRow) : undefined;
  return { rows, nextCursor, total };
}

export async function findOfficeById(
  prisma: PrismaClient,
  id: string,
): Promise<OfficeRow | null> {
  return prisma.office.findFirst({
    where: { id, softDelete: false },
    select: DEFAULT_SELECT,
  }) as Promise<OfficeRow | null>;
}

export async function checkCodeExists(
  prisma: PrismaClient,
  code: string,
  excludeId?: string,
): Promise<boolean> {
  const row = await prisma.office.findFirst({
    where: { code, softDelete: false, ...(excludeId ? { id: { not: excludeId } } : {}) },
    select: { id: true },
  });
  return row !== null;
}

export async function createOffice(
  prisma: PrismaClient,
  data: {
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
    hours?: Prisma.InputJsonValue | typeof Prisma.JsonNull;
    phone?: string;
    notes?: string;
    officeDependencyId?: string;
    aiMonthlyLimitUsd?: number;
  },
): Promise<OfficeRow> {
  return prisma.office.create({
    data: {
      name: data.name,
      code: data.code,
      typeId: data.typeId,
      icon: data.icon,
      countryCt: data.countryCt,
      address: data.address,
      addressStreet: data.addressStreet,
      addressPostalCode: data.addressPostalCode,
      addressCity: data.addressCity,
      addressCountry: data.addressCountry,
      regionCt: data.regionCt,
      cityCt: data.cityCt,
      gpsCoordinates: data.gpsCoordinates,
      hours: data.hours,
      phone: data.phone,
      notes: data.notes,
      officeDependencyId: data.officeDependencyId,
      ...(data.aiMonthlyLimitUsd !== undefined && { aiMonthlyLimitUsd: data.aiMonthlyLimitUsd }),
      status: true,
      updatedAt: Date.now(),
    },
    select: DEFAULT_SELECT,
  }) as Promise<OfficeRow>;
}

export async function updateOffice(
  prisma: PrismaClient,
  id: string,
  data: Partial<{
    name: string;
    code: string;
    typeId: OfficeType | null;
    icon: string;
    countryCt: string;
    address: string;
    addressStreet: string | null;
    addressPostalCode: string | null;
    addressCity: string | null;
    addressCountry: string | null;
    regionCt: string;
    cityCt: string;
    gpsCoordinates: string;
    hours: Prisma.InputJsonValue | typeof Prisma.JsonNull;
    phone: string;
    notes: string;
    officeDependencyId: string | null;
    status: boolean;
    aiMonthlyLimitUsd: number;
  }>,
): Promise<OfficeRow> {
  return prisma.office.update({
    where: { id },
    data: {
      ...(data.name !== undefined && { name: data.name }),
      ...(data.code !== undefined && { code: data.code }),
      ...(data.typeId !== undefined && { typeId: data.typeId }),
      ...(data.icon !== undefined && { icon: data.icon }),
      ...(data.countryCt !== undefined && { countryCt: data.countryCt }),
      ...(data.address !== undefined && { address: data.address }),
      ...('addressStreet' in data && { addressStreet: data.addressStreet }),
      ...('addressPostalCode' in data && { addressPostalCode: data.addressPostalCode }),
      ...('addressCity' in data && { addressCity: data.addressCity }),
      ...('addressCountry' in data && { addressCountry: data.addressCountry }),
      ...(data.regionCt !== undefined && { regionCt: data.regionCt }),
      ...(data.cityCt !== undefined && { cityCt: data.cityCt }),
      ...(data.gpsCoordinates !== undefined && { gpsCoordinates: data.gpsCoordinates }),
      ...(data.hours !== undefined && { hours: data.hours }),
      ...(data.phone !== undefined && { phone: data.phone }),
      ...(data.notes !== undefined && { notes: data.notes }),
      ...('officeDependencyId' in data && { officeDependencyId: data.officeDependencyId }),
      ...(data.status !== undefined && { status: data.status }),
      ...(data.aiMonthlyLimitUsd !== undefined && { aiMonthlyLimitUsd: data.aiMonthlyLimitUsd }),
      updatedAt: Date.now(),
    },
    select: DEFAULT_SELECT,
  }) as Promise<OfficeRow>;
}

export async function softDeleteOffice(prisma: PrismaClient, id: string): Promise<void> {
  await prisma.office.update({
    where: { id },
    data: { softDelete: true, updatedAt: Date.now() },
  });
}

export async function findTrashedOffices(
  prisma: PrismaClient,
  opts: { officeIds?: string[] } = {},
): Promise<OfficeRow[]> {
  const where: Record<string, unknown> = { softDelete: true };
  if (opts.officeIds?.length) where.id = { in: opts.officeIds };
  return prisma.office.findMany({
    where,
    select: DEFAULT_SELECT,
    orderBy: { name: 'asc' },
  }) as Promise<OfficeRow[]>;
}

export async function findOfficeByIdIncludingDeleted(
  prisma: PrismaClient,
  id: string,
): Promise<OfficeRow | null> {
  return prisma.office.findFirst({
    where: { id },
    select: DEFAULT_SELECT,
  }) as Promise<OfficeRow | null>;
}

export async function restoreOffice(prisma: PrismaClient, id: string): Promise<OfficeRow> {
  return prisma.office.update({
    where: { id },
    data: { softDelete: false, status: true, updatedAt: Date.now() },
    select: DEFAULT_SELECT,
  }) as Promise<OfficeRow>;
}

export async function getAncestorIds(
  prisma: PrismaClient,
  startId: string,
): Promise<string[]> {
  const rows = await prisma.$queryRaw<{ id: string }[]>(Prisma.sql`
    WITH RECURSIVE ancestors AS (
      SELECT id, office_dependency_id AS parent_id
      FROM office
      WHERE id = ${startId}

      UNION ALL

      SELECT o.id, o.office_dependency_id
      FROM office o
      INNER JOIN ancestors a ON o.id = a.parent_id
      WHERE a.parent_id IS NOT NULL
    )
    SELECT id FROM ancestors WHERE id != ${startId}
  `);
  return rows.map((r) => r.id);
}

/**
 * Expand a set of office ids to include all transitive descendants.
 *
 * Uses a single `WITH RECURSIVE` CTE starting from every id in `rootIds` and
 * following the `office_dependency_id` parent pointer downward to children.
 * Returns the original ids plus every descendant id — de-duplicated.
 *
 * Safe: ids are passed through `Prisma.sql` template tags (never string-
 * concatenated), so there is no SQL-injection surface.
 *
 * If `rootIds` is empty the function returns an empty array immediately
 * (fail-closed: no root ids → no scope → nothing visible).
 */
export async function getOfficeIdsWithDescendants(
  prisma: PrismaClient,
  rootIds: string[],
): Promise<string[]> {
  if (rootIds.length === 0) return [];

  // Build a VALUES list of the seed ids using Prisma.sql to keep parameterization safe.
  // Prisma.join produces: $1, $2, … without any string interpolation of user data.
  const rows = await prisma.$queryRaw<{ id: string }[]>(Prisma.sql`
    WITH RECURSIVE office_tree AS (
      -- Anchor: start from every root office the caller directly belongs to.
      SELECT id, office_dependency_id AS parent_id
      FROM office
      WHERE id IN (${Prisma.join(rootIds)})

      UNION ALL

      -- Recursive step: add each office whose parent is already in the set.
      SELECT o.id, o.office_dependency_id
      FROM office o
      INNER JOIN office_tree t ON o.office_dependency_id = t.id
    )
    SELECT DISTINCT id FROM office_tree
  `);

  return rows.map((r) => r.id);
}
