// Case-analytics repository — read-only aggregations for Casper sub-project E.
//
// All functions are office-scoped via `officeIds?: string[]`.
// `undefined` = admin (no office filter); `[]` = scoped user with no offices (returns nothing).
//
// center_enrollment has NO direct officeId — it is scoped via the related
// beneficiary.officeId. activity_event similarly has no officeId column
// and is scoped via JOIN to beneficiary.
//
// Raw SQL is used only for time-series bucketing (date_trunc). All other
// queries use the Prisma fluent API.

import { Prisma, type PrismaClient } from '@prisma/client';

// ── Shared helper ─────────────────────────────────────────────────────────────

/** Build Prisma IN-filter for officeId when a scope is provided. */
function officeFilter(officeIds: string[] | undefined): Prisma.beneficiaryWhereInput {
  if (officeIds === undefined) return {};
  if (officeIds.length === 0) return { officeId: { in: [] } };
  return { officeId: { in: officeIds } };
}

/** Build a SQL IN fragment for office_id scoping on beneficiary rows. */
function officeSqlFragment(officeIds: string[] | undefined, alias = 'b'): Prisma.Sql {
  if (officeIds === undefined) return Prisma.empty;
  const ids = officeIds.length > 0 ? officeIds : ['__none__'];
  return Prisma.sql`AND ${Prisma.raw(`${alias}.office_id`)} IN (${Prisma.join(ids)})`;
}

// ── Row type exports ──────────────────────────────────────────────────────────

export interface CaseStatusCountRow {
  caseStatus: string | null;
  count: number;
}

export interface EnrollmentByServiceRow {
  serviceName: string;
  count: number;
}

export interface CasePerOfficeRow {
  officeId: string | null;
  count: number;
}

export interface FormStatusBreakdownRow {
  formStatus: string | null;
  count: number;
}

export interface WeeklyCountRow {
  week: Date;
  count: number;
}

export interface WeeklyHoursRow {
  week: Date;
  hours: number;
}

export interface CaseloadSnapshotRow {
  beneficiaryId: string;
  firstName: string | null;
  lastName: string | null;
  officeId: string | null;
  enrollmentId: string;
  centerId: string;
  lastActivityDate: Date | null;
}

export interface AgeGenderRow {
  beneficiaryId: string;
  birthDate: Date | null;
  genderCt: string | null;
}

// ── Aggregations ──────────────────────────────────────────────────────────────

/** Count of beneficiaries by caseStatus (open / closed / archived). */
export async function caseStatusCounts(
  prisma: PrismaClient,
  opts: { officeIds?: string[] } = {},
): Promise<CaseStatusCountRow[]> {
  const rows = (await prisma.beneficiary.groupBy({
    by: ['caseStatus'],
    where: {
      softDelete: false,
      ...officeFilter(opts.officeIds),
    },
    _count: { _all: true },
  })) as unknown as Array<{ caseStatus: string | null; _count: { _all: number } }>;
  return rows.map((r) => ({ caseStatus: r.caseStatus, count: r._count._all }));
}

/** Count beneficiaries where caseStatus='open' AND caseArchivedAt is null. */
export async function activeCaseCount(
  prisma: PrismaClient,
  opts: { officeIds?: string[] } = {},
): Promise<number> {
  return prisma.beneficiary.count({
    where: {
      softDelete: false,
      caseStatus: 'open',
      caseArchivedAt: null,
      ...officeFilter(opts.officeIds),
    },
  });
}

/**
 * Count of distinct beneficiaries with at least one open center_enrollment,
 * office-scoped via the beneficiary relation.
 */
export async function activeEnrollmentBeneficiaryCount(
  prisma: PrismaClient,
  opts: { officeIds?: string[] } = {},
): Promise<number> {
  // Aggregate into distinct beneficiaryIds via groupBy
  const rows = await prisma.center_enrollment.groupBy({
    by: ['beneficiaryId'],
    where: {
      softDelete: false,
      status: 'open',
      beneficiary: {
        softDelete: false,
        ...(opts.officeIds !== undefined ? { officeId: { in: opts.officeIds.length > 0 ? opts.officeIds : ['__none__'] } } : {}),
      },
    },
  });
  return rows.length;
}

/**
 * Count of beneficiary_form_assignment rows with formStatus='pending_approval',
 * office-scoped via the beneficiary relation.
 */
export async function formsPendingValidationCount(
  prisma: PrismaClient,
  opts: { officeIds?: string[] } = {},
): Promise<number> {
  return prisma.beneficiary_form_assignment.count({
    where: {
      formStatus: 'pending_approval',
      beneficiary: {
        softDelete: false,
        ...(opts.officeIds !== undefined ? { officeId: { in: opts.officeIds.length > 0 ? opts.officeIds : ['__none__'] } } : {}),
      },
    },
  });
}

/**
 * Count of open center_enrollment rows grouped by service name.
 * The center_enrollment → center → center_service → service path is used.
 * Because Prisma groupBy can't traverse multi-hop relations for labelling,
 * we use raw SQL.
 */
export async function enrollmentsByService(
  prisma: PrismaClient,
  opts: { officeIds?: string[] } = {},
): Promise<EnrollmentByServiceRow[]> {
  type Row = { service_name: string; count: bigint };
  const officeJoin = officeSqlFragment(opts.officeIds, 'b');
  const rows = await prisma.$queryRaw<Row[]>(Prisma.sql`
    SELECT s.name AS service_name, COUNT(ce.id)::bigint AS count
    FROM   center_enrollment ce
    JOIN   beneficiary b ON b.id = ce.beneficiary_id AND b.soft_delete = false
    JOIN   center c ON c.id = ce.center_id
    JOIN   center_service cs ON cs.center_id = c.id AND cs.soft_delete = false
    JOIN   service s ON s.id = cs.service_id AND s.soft_delete = false
    WHERE  ce.soft_delete = false
      AND  ce.status = 'open'
      ${officeJoin}
    GROUP BY s.name
    ORDER BY count DESC
  `);
  return rows.map((r) => ({ serviceName: r.service_name, count: Number(r.count) }));
}

/** Count of all beneficiaries (softDelete=false) grouped by officeId. */
export async function casesPerOffice(
  prisma: PrismaClient,
  opts: { officeIds?: string[] } = {},
): Promise<CasePerOfficeRow[]> {
  const rows = (await prisma.beneficiary.groupBy({
    by: ['officeId'],
    where: {
      softDelete: false,
      ...officeFilter(opts.officeIds),
    },
    _count: { _all: true },
  })) as unknown as Array<{ officeId: string | null; _count: { _all: number } }>;
  return rows.map((r) => ({ officeId: r.officeId, count: r._count._all }));
}

/** Count of form assignments by formStatus. */
export async function formStatusBreakdown(
  prisma: PrismaClient,
  opts: { officeIds?: string[] } = {},
): Promise<FormStatusBreakdownRow[]> {
  const rows = (await prisma.beneficiary_form_assignment.groupBy({
    by: ['formStatus'],
    where: {
      beneficiary: {
        softDelete: false,
        ...(opts.officeIds !== undefined ? { officeId: { in: opts.officeIds.length > 0 ? opts.officeIds : ['__none__'] } } : {}),
      },
    },
    _count: { _all: true },
  })) as unknown as Array<{ formStatus: string | null; _count: { _all: number } }>;
  return rows.map((r) => ({ formStatus: r.formStatus, count: r._count._all }));
}

/**
 * Weekly new-intake counts for the last `weeks` weeks (default 12),
 * bucketed by date_trunc('week', created_at) on beneficiary.
 * Returns sparse rows (weeks with zero intakes are omitted); the service
 * zero-fills via `zeroFillWeeks`.
 */
export async function newIntakesByWeek(
  prisma: PrismaClient,
  opts: { officeIds?: string[]; weeks?: number } = {},
): Promise<WeeklyCountRow[]> {
  const weeks = opts.weeks ?? 12;
  const since = new Date(Date.now() - weeks * 7 * 24 * 60 * 60 * 1000);
  type Row = { week: Date; count: bigint };
  const officeJoin = officeSqlFragment(opts.officeIds, 'b');
  const rows = await prisma.$queryRaw<Row[]>(Prisma.sql`
    SELECT date_trunc('week', b.created_at) AS week,
           COUNT(*)::bigint AS count
    FROM   beneficiary b
    WHERE  b.soft_delete = false
      AND  b.created_at >= ${since}
      ${officeJoin}
    GROUP BY 1
    ORDER BY 1 ASC
  `);
  return rows.map((r) => ({ week: r.week, count: Number(r.count) }));
}

/**
 * Weekly count of approved form assignments (formStatus='approved'),
 * bucketed by approved_at week, last `weeks` weeks (default 12).
 */
export async function formsFinalizedByWeek(
  prisma: PrismaClient,
  opts: { officeIds?: string[]; weeks?: number } = {},
): Promise<WeeklyCountRow[]> {
  const weeks = opts.weeks ?? 12;
  const since = new Date(Date.now() - weeks * 7 * 24 * 60 * 60 * 1000);
  type Row = { week: Date; count: bigint };
  const officeJoin = officeSqlFragment(opts.officeIds, 'b');
  const rows = await prisma.$queryRaw<Row[]>(Prisma.sql`
    SELECT date_trunc('week', fa.approved_at) AS week,
           COUNT(*)::bigint AS count
    FROM   beneficiary_form_assignment fa
    JOIN   beneficiary b ON b.id = fa.beneficiary_id AND b.soft_delete = false
    WHERE  fa.form_status = 'approved'
      AND  fa.approved_at IS NOT NULL
      AND  fa.approved_at >= ${since}
      ${officeJoin}
    GROUP BY 1
    ORDER BY 1 ASC
  `);
  return rows.map((r) => ({ week: r.week, count: Number(r.count) }));
}

/**
 * Weekly SUM of activity_event.hours joined to beneficiary for office scoping,
 * last `weeks` weeks (default 12). Buckets by event_date week.
 */
export async function activityHoursByWeek(
  prisma: PrismaClient,
  opts: { officeIds?: string[]; weeks?: number } = {},
): Promise<WeeklyHoursRow[]> {
  const weeks = opts.weeks ?? 12;
  const since = new Date(Date.now() - weeks * 7 * 24 * 60 * 60 * 1000);
  type Row = { week: Date; hours: string };
  const officeJoin = officeSqlFragment(opts.officeIds, 'b');
  const rows = await prisma.$queryRaw<Row[]>(Prisma.sql`
    SELECT date_trunc('week', ae.event_date) AS week,
           COALESCE(SUM(ae.hours), 0)::text AS hours
    FROM   activity_event ae
    JOIN   beneficiary b ON b.id = ae.beneficiary_id AND b.soft_delete = false
    WHERE  ae.soft_delete = false
      AND  ae.event_date >= ${since}
      ${officeJoin}
    GROUP BY 1
    ORDER BY 1 ASC
  `);
  return rows.map((r) => ({ week: r.week, hours: Number(r.hours) }));
}

/** Count of approved form assignments finalized this calendar week. */
export async function formsFinalizedThisWeek(
  prisma: PrismaClient,
  opts: { officeIds?: string[] } = {},
): Promise<number> {
  // Start of current ISO week (Monday 00:00 UTC)
  const now = new Date();
  const dayOfWeek = now.getUTCDay(); // 0=Sun
  const daysFromMonday = (dayOfWeek + 6) % 7;
  const weekStart = new Date(Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - daysFromMonday));
  return prisma.beneficiary_form_assignment.count({
    where: {
      formStatus: 'approved',
      approvedAt: { gte: weekStart },
      beneficiary: {
        softDelete: false,
        ...(opts.officeIds !== undefined ? { officeId: { in: opts.officeIds.length > 0 ? opts.officeIds : ['__none__'] } } : {}),
      },
    },
  });
}

/**
 * Average days from assignedAt to approvedAt for approved form assignments.
 * Returns null when there are no approved assignments.
 */
export async function avgDaysToFinalize(
  prisma: PrismaClient,
  opts: { officeIds?: string[] } = {},
): Promise<number | null> {
  type Row = { avg_days: string | null };
  const officeJoin = officeSqlFragment(opts.officeIds, 'b');
  const rows = await prisma.$queryRaw<Row[]>(Prisma.sql`
    SELECT AVG(
      EXTRACT(EPOCH FROM (fa.approved_at - fa.assigned_at)) / 86400.0
    )::text AS avg_days
    FROM   beneficiary_form_assignment fa
    JOIN   beneficiary b ON b.id = fa.beneficiary_id AND b.soft_delete = false
    WHERE  fa.form_status = 'approved'
      AND  fa.approved_at IS NOT NULL
      ${officeJoin}
  `);
  const val = rows[0]?.avg_days;
  if (val == null) return null;
  const n = Number(val);
  return Number.isFinite(n) ? Math.round(n * 10) / 10 : null;
}

/**
 * Caseload snapshot: open center_enrollments joined to their beneficiary,
 * plus the latest activity_event.event_date per beneficiary (for idle-days
 * computation in the service). Office-scoped via beneficiary.
 */
export async function caseloadSnapshotRows(
  prisma: PrismaClient,
  opts: { officeIds?: string[] } = {},
): Promise<CaseloadSnapshotRow[]> {
  type Row = {
    beneficiary_id: string;
    first_name: string | null;
    last_name: string | null;
    office_id: string | null;
    enrollment_id: string;
    center_id: string;
    last_activity_date: Date | null;
  };
  const officeJoin = officeSqlFragment(opts.officeIds, 'b');
  const rows = await prisma.$queryRaw<Row[]>(Prisma.sql`
    SELECT
      b.id          AS beneficiary_id,
      b.first_name  AS first_name,
      b.last_name   AS last_name,
      b.office_id   AS office_id,
      ce.id         AS enrollment_id,
      ce.center_id  AS center_id,
      (
        SELECT MAX(ae.event_date)
        FROM   activity_event ae
        WHERE  ae.beneficiary_id = b.id
          AND  ae.soft_delete = false
      )             AS last_activity_date
    FROM   center_enrollment ce
    JOIN   beneficiary b ON b.id = ce.beneficiary_id AND b.soft_delete = false
    WHERE  ce.soft_delete = false
      AND  ce.status = 'open'
      ${officeJoin}
    ORDER BY b.last_name, b.first_name
  `);
  return rows.map((r) => ({
    beneficiaryId: r.beneficiary_id,
    firstName: r.first_name,
    lastName: r.last_name,
    officeId: r.office_id,
    enrollmentId: r.enrollment_id,
    centerId: r.center_id,
    lastActivityDate: r.last_activity_date,
  }));
}

// ── Monthly counts ────────────────────────────────────────────────────────────

export interface MonthlyCountsResult {
  newBeneficiaries: number;
  enrollmentsStarted: number;
  enrollmentsClosed: number;
  formsApproved: number;
  activityHours: number;
}

/**
 * Count activity metrics scoped to a calendar month [start, end).
 * Office-scoped via beneficiary.officeId.
 */
export async function monthlyCounts(
  prisma: PrismaClient,
  opts: { officeIds?: string[]; start: Date; end: Date },
): Promise<MonthlyCountsResult> {
  const { start, end } = opts;
  const officeWhere = officeFilter(opts.officeIds);

  const [newBeneficiaries, enrollmentsStarted, enrollmentsClosed, formsApproved] =
    await Promise.all([
      // New beneficiaries created in range
      prisma.beneficiary.count({
        where: {
          softDelete: false,
          createdAt: { gte: start, lt: end },
          ...officeWhere,
        },
      }),
      // Enrollments started (enrolled_at) in range
      prisma.center_enrollment.count({
        where: {
          softDelete: false,
          enrolledAt: { gte: start, lt: end },
          beneficiary: {
            softDelete: false,
            ...(opts.officeIds !== undefined
              ? { officeId: { in: opts.officeIds.length > 0 ? opts.officeIds : ['__none__'] } }
              : {}),
          },
        },
      }),
      // Enrollments closed (closed_at) in range
      prisma.center_enrollment.count({
        where: {
          softDelete: false,
          closedAt: { gte: start, lt: end },
          beneficiary: {
            softDelete: false,
            ...(opts.officeIds !== undefined
              ? { officeId: { in: opts.officeIds.length > 0 ? opts.officeIds : ['__none__'] } }
              : {}),
          },
        },
      }),
      // Forms approved in range
      prisma.beneficiary_form_assignment.count({
        where: {
          formStatus: 'approved',
          approvedAt: { gte: start, lt: end },
          beneficiary: {
            softDelete: false,
            ...(opts.officeIds !== undefined
              ? { officeId: { in: opts.officeIds.length > 0 ? opts.officeIds : ['__none__'] } }
              : {}),
          },
        },
      }),
    ]);

  // Activity hours SUM via raw SQL (no Decimal aggregate in Prisma fluent API for this join pattern)
  type HoursRow = { total: string | null };
  const officeJoin = officeSqlFragment(opts.officeIds, 'b');
  const hoursRows = await prisma.$queryRaw<HoursRow[]>(Prisma.sql`
    SELECT COALESCE(SUM(ae.hours), 0)::text AS total
    FROM   activity_event ae
    JOIN   beneficiary b ON b.id = ae.beneficiary_id AND b.soft_delete = false
    WHERE  ae.soft_delete = false
      AND  ae.event_date >= ${start}
      AND  ae.event_date < ${end}
      ${officeJoin}
  `);
  const activityHours = Math.round(Number(hoursRows[0]?.total ?? '0') * 10) / 10;

  return { newBeneficiaries, enrollmentsStarted, enrollmentsClosed, formsApproved, activityHours };
}

/**
 * Beneficiary birthDate + genderCt for age/gender distribution chart.
 * Excludes soft-deleted records.
 */
export async function ageGenderRows(
  prisma: PrismaClient,
  opts: { officeIds?: string[] } = {},
): Promise<AgeGenderRow[]> {
  const rows = await prisma.beneficiary.findMany({
    where: {
      softDelete: false,
      ...officeFilter(opts.officeIds),
    },
    select: {
      id: true,
      birthDate: true,
      genderCt: true,
    },
  });
  return rows.map((r) => ({
    beneficiaryId: r.id,
    birthDate: r.birthDate,
    genderCt: r.genderCt,
  }));
}
