import { Prisma, type PrismaClient } from '@prisma/client';
import { combineWhere, listKeyset } from './_list/keyset';
import { translateFilterGroups } from './_list/filter-groups';
import type { FilterFieldConfig, FilterGroupDto, SortFieldConfig } from './_list/types';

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
  /** Advanced FilterBuilder groups, translated server-side (toolkit). */
  filterGroups?: FilterGroupDto[];
}

// Sortable columns (scalars + the `office` relation). `tags` (array) is omitted.
const BENEFICIARY_SORT_FIELDS: SortFieldConfig = {
  firstName: {},
  lastName: {},
  email: {},
  username: {},
  caseCode: {},
  status: {},
  genderCt: {},
  gradeLevel: {},
  birthDate: { isDate: true },
  createdAt: { isDate: true },
  office: { relation: { path: 'office', field: 'name' } },
};

// Filterable columns with their logical types (drives FilterBuilder + translation).
const BENEFICIARY_FILTER_FIELDS: FilterFieldConfig = {
  firstName: { type: 'text' },
  lastName: { type: 'text' },
  email: { type: 'text' },
  username: { type: 'text' },
  caseCode: { type: 'text' },
  caseType: { type: 'select' },
  status: { type: 'select' },
  genderCt: { type: 'select' },
  gradeLevel: { type: 'select' },
  birthDate: { type: 'date' },
  createdAt: { type: 'date' },
  tags: { type: 'array' },
  office: { type: 'text', relation: { path: 'office', field: 'name' } },
};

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
  maritalStatusCt: true,
  educationLevelCt: true,
  addressCountryCt: true,
  tags: true,
  profilePhotoDmsId: true,
  caseCode: true,
  caseStatus: true,
  caseType: true,
  assignedWorkerId: true,
  referralDate: true,
  riskLevelCt: true,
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
  maritalStatusCt: string | null;
  educationLevelCt: string | null;
  addressCountryCt: string | null;
  tags: string[];
  profilePhotoDmsId: string | null;
  caseCode: string | null;
  caseStatus: string | null;
  caseType: string | null;
  assignedWorkerId: string | null;
  referralDate: Date | null;
  riskLevelCt: string | null;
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

export async function listBeneficiaries(
  prisma: PrismaClient,
  params: BeneficiaryListParams = {},
): Promise<{ rows: BeneficiaryRow[]; nextCursor?: string; total: number }> {
  // Base where = simple filters AND any translated advanced filter groups.
  const baseWhere = combineWhere(
    buildWhere(params.filters),
    translateFilterGroups(params.filterGroups, BENEFICIARY_FILTER_FIELDS),
  );

  return listKeyset<BeneficiaryRow>({
    findMany: (args) =>
      prisma.beneficiary.findMany({
        where: args.where,
        select: DEFAULT_SELECT,
        orderBy: args.orderBy,
        take: args.take,
      }) as Promise<BeneficiaryRow[]>,
    count: (where) => prisma.beneficiary.count({ where }),
    baseWhere,
    sort: params.sort,
    sortConfig: BENEFICIARY_SORT_FIELDS,
    defaultSortField: 'createdAt',
    cursor: params.cursor,
    limit: params.limit ?? 25,
  });
}

// ─── Dashboard widget-data helpers (lean aggregations) ─────────────────────────
// Read-only counts/groupings for the Dashboard Builder KPI/chart widgets. The
// service layer injects the office-scope allowlist (`officeIds`); `undefined`
// (admin) skips the office filter. All exclude soft-deleted rows.

/** Count beneficiaries, scoped by office allowlist and optional status. */
export async function countBeneficiaries(
  prisma: PrismaClient,
  opts: { officeIds?: string[]; status?: string; createdAfter?: Date; createdBefore?: Date } = {},
): Promise<number> {
  return prisma.beneficiary.count({
    where: {
      softDelete: false,
      ...(opts.officeIds ? { officeId: { in: opts.officeIds } } : {}),
      ...(opts.status ? { status: opts.status } : {}),
      ...(opts.createdAfter || opts.createdBefore
        ? {
            createdAt: {
              ...(opts.createdAfter ? { gte: opts.createdAfter } : {}),
              ...(opts.createdBefore ? { lt: opts.createdBefore } : {}),
            },
          }
        : {}),
    },
  });
}

/** Group beneficiary counts by office (for the by-office bar chart). */
export async function groupByOffice(
  prisma: PrismaClient,
  opts: { officeIds?: string[] } = {},
): Promise<Array<{ officeId: string | null; count: number }>> {
  const rows = (await prisma.beneficiary.groupBy({
    by: ['officeId'],
    where: {
      softDelete: false,
      ...(opts.officeIds ? { officeId: { in: opts.officeIds } } : {}),
    },
    _count: { _all: true },
  })) as unknown as Array<{ officeId: string | null; _count: { _all: number } }>;
  return rows.map((r) => ({ officeId: r.officeId, count: r._count._all }));
}

/** Group beneficiary counts by status (for the by-status pie chart). */
export async function groupByStatus(
  prisma: PrismaClient,
  opts: { officeIds?: string[] } = {},
): Promise<Array<{ status: string | null; count: number }>> {
  const rows = (await prisma.beneficiary.groupBy({
    by: ['status'],
    where: {
      softDelete: false,
      ...(opts.officeIds ? { officeId: { in: opts.officeIds } } : {}),
    },
    _count: { _all: true },
  })) as unknown as Array<{ status: string | null; _count: { _all: number } }>;
  return rows.map((r) => ({ status: r.status, count: r._count._all }));
}

/**
 * Daily created-beneficiary counts over the last `days` days (UTC day buckets),
 * for the trend line chart. Returns only days with activity, ascending; the
 * service pads missing days to a continuous zero-filled series (mirrors the
 * library.repository `dailyAccessCounts` pattern).
 */
export async function trendByDay(
  prisma: PrismaClient,
  opts: { officeIds?: string[]; days?: number } = {},
): Promise<Array<{ date: string; count: number }>> {
  const days = opts.days ?? 30;
  const since = new Date(Date.now() - days * 24 * 60 * 60 * 1000);
  type Row = { date: Date; count: bigint };

  // Office filter is applied via a parameterized IN clause only when scoped.
  const officeFilter =
    opts.officeIds !== undefined
      ? Prisma.sql`AND office_id IN (${Prisma.join(opts.officeIds.length > 0 ? opts.officeIds : ['__none__'])})`
      : Prisma.empty;

  const rows = await prisma.$queryRaw<Row[]>(Prisma.sql`
    SELECT date_trunc('day', created_at) AS date,
           COUNT(*)::bigint AS count
    FROM   beneficiary
    WHERE  soft_delete = false
      AND  created_at >= ${since}
      ${officeFilter}
    GROUP  BY 1
    ORDER  BY 1 ASC
  `);

  return rows.map((r) => ({ date: r.date.toISOString().slice(0, 10), count: Number(r.count) }));
}

/** Group beneficiary counts by riskLevelCt (for the risk-distribution pie chart). */
export async function groupByRiskLevel(
  prisma: PrismaClient,
  opts: { officeIds?: string[] } = {},
): Promise<Array<{ riskLevelCt: string | null; count: number }>> {
  const rows = (await prisma.beneficiary.groupBy({
    by: ['riskLevelCt'],
    where: {
      softDelete: false,
      ...(opts.officeIds ? { officeId: { in: opts.officeIds } } : {}),
    },
    _count: { _all: true },
  })) as unknown as Array<{ riskLevelCt: string | null; _count: { _all: number } }>;
  return rows.map((r) => ({ riskLevelCt: r.riskLevelCt, count: r._count._all }));
}

/** Group beneficiary counts by officeId AND riskLevelCt (for the risk-by-office stacked chart). */
export async function groupByOfficeRisk(
  prisma: PrismaClient,
  opts: { officeIds?: string[] } = {},
): Promise<Array<{ officeId: string | null; riskLevelCt: string | null; count: number }>> {
  const rows = (await prisma.beneficiary.groupBy({
    by: ['officeId', 'riskLevelCt'],
    where: {
      softDelete: false,
      ...(opts.officeIds ? { officeId: { in: opts.officeIds } } : {}),
    },
    _count: { _all: true },
  })) as unknown as Array<{
    officeId: string | null;
    riskLevelCt: string | null;
    _count: { _all: number };
  }>;
  return rows.map((r) => ({ officeId: r.officeId, riskLevelCt: r.riskLevelCt, count: r._count._all }));
}

/**
 * Form-completion rate over beneficiary form assignments = completed / total.
 * Scoped via the related `beneficiary.officeId IN officeIds`. Returns the raw
 * counts; the service formats the percentage. `completed` counts assignments
 * with status='completed' (the model's completedAt-backed terminal state).
 */
export async function formCompletionRate(
  prisma: PrismaClient,
  opts: { officeIds?: string[]; formId?: string } = {},
): Promise<{ completed: number; total: number }> {
  const where = {
    ...(opts.formId ? { formDefinitionId: opts.formId } : {}),
    // Multitenancy: scope assignments through their beneficiary's office.
    ...(opts.officeIds
      ? { beneficiary: { officeId: { in: opts.officeIds }, softDelete: false } }
      : { beneficiary: { softDelete: false } }),
  } as const;

  const [completed, total] = await Promise.all([
    prisma.beneficiary_form_assignment.count({ where: { ...where, status: 'completed' } }),
    prisma.beneficiary_form_assignment.count({ where }),
  ]);
  return { completed, total };
}

export type AssignmentRow = {
  id: string;
  status: string;
  dueAt: Date | null;
  completedAt: Date | null;
  assignedAt: Date;
  beneficiary: { firstName: string | null; lastName: string | null } | null;
  formDefinition: { name: string | null } | null;
};

/**
 * List recent form assignments, scoped via the related beneficiary's office.
 * Optional `status` filter; ordered by dueAt asc (soonest/overdue first), nulls
 * last, then assignedAt desc. The service flags overdue (dueAt < now AND
 * status pending).
 */
export async function listAssignments(
  prisma: PrismaClient,
  opts: { officeIds?: string[]; status?: string; limit?: number } = {},
): Promise<AssignmentRow[]> {
  const limit = Math.min(opts.limit ?? 8, 50);
  const rows = await prisma.beneficiary_form_assignment.findMany({
    where: {
      ...(opts.status ? { status: opts.status } : {}),
      ...(opts.officeIds
        ? { beneficiary: { officeId: { in: opts.officeIds }, softDelete: false } }
        : { beneficiary: { softDelete: false } }),
    },
    select: {
      id: true,
      status: true,
      dueAt: true,
      completedAt: true,
      assignedAt: true,
      beneficiary: { select: { firstName: true, lastName: true } },
      formDefinition: { select: { name: true } },
    },
    orderBy: [{ dueAt: { sort: 'asc', nulls: 'last' } }, { assignedAt: 'desc' }],
    take: limit,
  });
  return rows as AssignmentRow[];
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
  prisma: PrismaClient | Prisma.TransactionClient,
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
    maritalStatusCt?: string;
    educationLevelCt?: string;
    addressCountryCt?: string;
    tags?: string[];
    profilePhotoDmsId?: string | null;
    caseCode?: string | null;
    caseType?: string;
    assignedWorkerId?: string | null;
    referralDate?: Date | null;
    riskLevelCt?: string;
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
      ...(data.maritalStatusCt !== undefined && { maritalStatusCt: data.maritalStatusCt }),
      ...(data.educationLevelCt !== undefined && { educationLevelCt: data.educationLevelCt }),
      ...(data.addressCountryCt !== undefined && { addressCountryCt: data.addressCountryCt }),
      ...(data.tags !== undefined && { tags: data.tags }),
      ...(data.profilePhotoDmsId !== undefined && { profilePhotoDmsId: data.profilePhotoDmsId }),
      ...(data.caseCode !== undefined && { caseCode: data.caseCode }),
      ...(data.caseType !== undefined && { caseType: data.caseType }),
      ...(data.assignedWorkerId !== undefined && { assignedWorkerId: data.assignedWorkerId }),
      ...(data.referralDate !== undefined && { referralDate: data.referralDate }),
      ...(data.riskLevelCt !== undefined && { riskLevelCt: data.riskLevelCt }),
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
    maritalStatusCt: string;
    educationLevelCt: string;
    addressCountryCt: string;
    tags: string[];
    profilePhotoDmsId: string | null;
    caseType: string;
    assignedWorkerId: string | null;
    referralDate: Date;
    riskLevelCt: string;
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
      ...(data.maritalStatusCt !== undefined && { maritalStatusCt: data.maritalStatusCt }),
      ...(data.educationLevelCt !== undefined && { educationLevelCt: data.educationLevelCt }),
      ...(data.addressCountryCt !== undefined && { addressCountryCt: data.addressCountryCt }),
      ...(data.tags !== undefined && { tags: data.tags }),
      ...(data.profilePhotoDmsId !== undefined && { profilePhotoDmsId: data.profilePhotoDmsId }),
      ...(data.caseType !== undefined && { caseType: data.caseType }),
      ...(data.assignedWorkerId !== undefined && { assignedWorkerId: data.assignedWorkerId }),
      ...(data.referralDate !== undefined && { referralDate: data.referralDate }),
      ...(data.riskLevelCt !== undefined && { riskLevelCt: data.riskLevelCt }),
      updatedAt: Date.now(),
    },
    select: DEFAULT_SELECT,
  }) as Promise<BeneficiaryRow>;
}

export async function softDeleteBeneficiary(
  prisma: PrismaClient,
  id: string,
): Promise<void> {
  // CRIT-2: kept for backward compatibility but the canonical path is
  // `setBeneficiaryStatus(prisma, id, 'inactive', { softDelete: true })`
  // which also bumps `sessionVersion` and stamps the audit watermark.
  // Direct calls from the service layer are deprecated; remove after the
  // remaining callers (see CRIT-2 report) are migrated.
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
