import type { PrismaClient } from '@prisma/client';

export interface BeneficiaryListParams {
  cursor?: string;
  limit?: number;
  sort?: { field: string; dir: 'asc' | 'desc' };
  filters?: {
    search?: string;
    status?: string;
    /** Single client-requested office. Untrusted — validate against scope. */
    officeId?: string;
    /** Office-scope allowlist injected by the service layer (multitenancy). */
    officeIds?: string[];
    genderCt?: string;
  };
}

const DEFAULT_SELECT = {
  id: true,
  firstName: true,
  lastName: true,
  email: true,
  username: true,
  genderCt: true,
  gradeLevel: true,
  cityCt: true,
  teacherCt: true,
  birthDate: true,
  photo: true,
  objectField: true,
  status: true,
  officeId: true,
  createdAt: true,
  softDelete: true,
  office: { select: { id: true, name: true, code: true } },
} as const;

export type BeneficiaryRow = {
  id: string;
  firstName: string | null;
  lastName: string | null;
  email: string | null;
  username: string | null;
  genderCt: string | null;
  gradeLevel: string | null;
  cityCt: string | null;
  teacherCt: string | null;
  birthDate: Date | null;
  photo: string | null;
  objectField: unknown;
  status: string | null;
  officeId: string | null;
  createdAt: Date | null;
  softDelete: boolean | null;
  office: { id: string; name: string | null; code: string } | null;
};

function buildWhere(filters: BeneficiaryListParams['filters'] = {}) {
  const where: Record<string, unknown> = { softDelete: false };
  if (filters.status) where.status = filters.status;
  // Office-scope allowlist wins over the (untrusted) single `officeId`.
  if (filters.officeIds) where.officeId = { in: filters.officeIds };
  else if (filters.officeId) where.officeId = filters.officeId;
  if (filters.genderCt) where.genderCt = filters.genderCt;
  if (filters.search) {
    where.OR = [
      { firstName: { contains: filters.search, mode: 'insensitive' } },
      { lastName: { contains: filters.search, mode: 'insensitive' } },
      { email: { contains: filters.search, mode: 'insensitive' } },
      { username: { contains: filters.search, mode: 'insensitive' } },
    ];
  }
  return where;
}

const DATE_SORT_FIELDS = new Set(['createdAt', 'birthDate']);

type CursorPayload = { sortValue: string; id: string };

function encodeCursor(row: BeneficiaryRow, sortField: string): string {
  const raw = (row as Record<string, unknown>)[sortField];
  const sortValue = raw instanceof Date ? raw.toISOString() : String(raw ?? '');
  return Buffer.from(JSON.stringify({ sortValue, id: row.id })).toString('base64');
}

function decodeCursor(cursor: string): CursorPayload | null {
  try {
    return JSON.parse(Buffer.from(cursor, 'base64').toString('utf-8')) as CursorPayload;
  } catch {
    return null;
  }
}

export async function listBeneficiaries(
  prisma: PrismaClient,
  params: BeneficiaryListParams = {},
): Promise<{ rows: BeneficiaryRow[]; nextCursor: string | undefined; total: number }> {
  const limit = Math.min(params.limit ?? 25, 100);
  const baseWhere = buildWhere(params.filters);

  const sortField = params.sort?.field ?? 'createdAt';
  const sortDir = params.sort?.dir ?? 'desc';
  const orderBy = [{ [sortField]: sortDir }, { id: 'asc' as const }];

  let queryWhere: Record<string, unknown> = baseWhere;
  if (params.cursor) {
    const decoded = decodeCursor(params.cursor);
    if (decoded) {
      const cursorSortVal: unknown = DATE_SORT_FIELDS.has(sortField)
        ? new Date(decoded.sortValue)
        : decoded.sortValue;
      const ltgt = sortDir === 'desc' ? 'lt' : 'gt';
      queryWhere = {
        AND: [
          baseWhere,
          {
            OR: [
              { [sortField]: { [ltgt]: cursorSortVal } },
              { [sortField]: cursorSortVal, id: { gt: decoded.id } },
            ],
          },
        ],
      };
    }
  }

  const [rows, total] = await Promise.all([
    prisma.beneficiary.findMany({
      where: queryWhere,
      select: DEFAULT_SELECT,
      orderBy,
      take: limit + 1,
    }) as Promise<BeneficiaryRow[]>,
    prisma.beneficiary.count({ where: baseWhere }),
  ]);

  const hasMore = rows.length > limit;
  if (hasMore) rows.pop();
  const lastRow = rows[rows.length - 1];
  const nextCursor = hasMore && lastRow ? encodeCursor(lastRow, sortField) : undefined;

  return { rows, nextCursor, total };
}

export async function findBeneficiaryById(
  prisma: PrismaClient,
  id: string,
  opts: { includeDeleted?: boolean; officeIds?: string[] } = {},
): Promise<BeneficiaryRow | null> {
  return prisma.beneficiary.findFirst({
    where: {
      id,
      ...(opts.includeDeleted ? {} : { softDelete: false }),
      // Multitenancy: a scoped caller may only resolve a record inside its
      // office allowlist. `undefined` (admin) skips the filter entirely.
      ...(opts.officeIds ? { officeId: { in: opts.officeIds } } : {}),
    },
    select: DEFAULT_SELECT,
  }) as Promise<BeneficiaryRow | null>;
}

export async function createBeneficiary(
  prisma: PrismaClient,
  data: {
    firstName: string;
    lastName: string;
    email: string;
    username: string;
    passwordHash: string;
    genderCt?: string;
    gradeLevel?: string;
    cityCt?: string;
    teacherCt?: string;
    birthDate?: Date;
    photo?: string;
    objectField?: unknown;
    officeId?: string;
  },
): Promise<BeneficiaryRow> {
  return prisma.beneficiary.create({
    data: {
      firstName: data.firstName,
      lastName: data.lastName,
      email: data.email,
      username: data.username,
      password: data.passwordHash,
      genderCt: data.genderCt,
      gradeLevel: data.gradeLevel,
      cityCt: data.cityCt,
      teacherCt: data.teacherCt,
      birthDate: data.birthDate,
      photo: data.photo,
      objectField: data.objectField as never,
      officeId: data.officeId,
      status: 'active',
      updatedAt: Date.now(),
    },
    select: DEFAULT_SELECT,
  }) as Promise<BeneficiaryRow>;
}

export async function updateBeneficiary(
  prisma: PrismaClient,
  id: string,
  data: Partial<{
    firstName: string;
    lastName: string;
    email: string;
    username: string;
    passwordHash: string;
    genderCt: string;
    gradeLevel: string;
    cityCt: string;
    teacherCt: string;
    birthDate: Date;
    photo: string;
    objectField: unknown;
    officeId: string;
    status: string;
  }>,
): Promise<BeneficiaryRow> {
  return prisma.beneficiary.update({
    where: { id },
    data: {
      ...(data.firstName !== undefined && { firstName: data.firstName }),
      ...(data.lastName !== undefined && { lastName: data.lastName }),
      ...(data.email !== undefined && { email: data.email }),
      ...(data.username !== undefined && { username: data.username }),
      ...(data.passwordHash !== undefined && { password: data.passwordHash }),
      ...(data.genderCt !== undefined && { genderCt: data.genderCt }),
      ...(data.gradeLevel !== undefined && { gradeLevel: data.gradeLevel }),
      ...(data.cityCt !== undefined && { cityCt: data.cityCt }),
      ...(data.teacherCt !== undefined && { teacherCt: data.teacherCt }),
      ...(data.birthDate !== undefined && { birthDate: data.birthDate }),
      ...(data.photo !== undefined && { photo: data.photo }),
      ...(data.objectField !== undefined && { objectField: data.objectField as never }),
      ...(data.officeId !== undefined && { officeId: data.officeId }),
      ...(data.status !== undefined && { status: data.status }),
      updatedAt: Date.now(),
    },
    select: DEFAULT_SELECT,
  }) as Promise<BeneficiaryRow>;
}

export async function softDeleteBeneficiary(
  prisma: PrismaClient,
  id: string,
): Promise<void> {
  await prisma.beneficiary.update({
    where: { id },
    data: { softDelete: true, updatedAt: Date.now() },
  });
}

export async function restoreBeneficiary(
  prisma: PrismaClient,
  id: string,
): Promise<void> {
  await prisma.beneficiary.update({
    where: { id },
    data: { softDelete: false, updatedAt: Date.now() },
  });
}

export async function checkEmailExists(
  prisma: PrismaClient,
  email: string,
  excludeId?: string,
): Promise<boolean> {
  const row = await prisma.beneficiary.findFirst({
    where: { email, softDelete: false, ...(excludeId ? { id: { not: excludeId } } : {}) },
    select: { id: true },
  });
  return row !== null;
}

export async function checkUsernameExists(
  prisma: PrismaClient,
  username: string,
  excludeId?: string,
): Promise<boolean> {
  const row = await prisma.beneficiary.findFirst({
    where: { username, softDelete: false, ...(excludeId ? { id: { not: excludeId } } : {}) },
    select: { id: true },
  });
  return row !== null;
}
