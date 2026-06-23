// Outcome-analytics repository — read-only cross-beneficiary outcome aggregations
// for Casper sub-project E.
//
// Heavy aggregation math (avgImprovement, changeByIndicator, riskTrend, etc.)
// is deliberately kept in the SERVICE (pure + unit-testable). The repo fetches
// raw rows efficiently; the service groups and computes deltas.
//
// measurement.office_id is a DENORMALIZED column (see schema). When scoped we
// filter `WHERE m.office_id IN (officeIds)`. For engagement we scope via
// the beneficiary relation.

import { Prisma, type PrismaClient } from '@prisma/client';

// ── Row types ─────────────────────────────────────────────────────────────────

export interface MeasurementRollupRow {
  beneficiaryId: string;
  indicatorId: string;
  indicatorCode: string;
  indicatorName: string;
  scaleId: string;
  scaleCode: string;
  scaleKind: string;
  valueNum: number | null;
  valueCode: string | null;
  measuredOn: Date;
}

export interface EngagementByPathwayRow {
  pathwayCode: string;
  pathwayName: string;
  count: number;
}

// ── Helpers ───────────────────────────────────────────────────────────────────

function officeSqlFragment(officeIds: string[] | undefined, alias = 'm'): Prisma.Sql {
  if (officeIds === undefined) return Prisma.empty;
  const ids = officeIds.length > 0 ? officeIds : ['__none__'];
  return Prisma.sql`AND ${Prisma.raw(`${alias}.office_id`)} IN (${Prisma.join(ids)})`;
}

// ── Queries ───────────────────────────────────────────────────────────────────

/**
 * Fetch measurement rows for cross-beneficiary rollup.
 * Joins indicator (for code) and measurement_scale (for code+kind) so the
 * service can group by scaleCode and compute ordinal deltas safely.
 *
 * Filters:
 *  - `officeIds`     — WHERE m.office_id IN (...) (denormalized on measurement)
 *  - `indicatorCode` — WHERE i.code = ?
 *  - `indicatorId`   — WHERE m.indicator_id = ?
 *  - `scaleCodes`    — WHERE s.code IN (...)
 */
export async function measurementsForRollup(
  prisma: PrismaClient,
  opts: {
    officeIds?: string[];
    indicatorCode?: string;
    indicatorId?: string;
    scaleCodes?: string[];
  } = {},
): Promise<MeasurementRollupRow[]> {
  type Row = {
    beneficiary_id: string;
    indicator_id: string;
    indicator_code: string;
    indicator_name: string;
    scale_id: string;
    scale_code: string;
    scale_kind: string;
    value_num: number | null;
    value_code: string | null;
    measured_on: Date;
  };

  const officeJoin = officeSqlFragment(opts.officeIds, 'm');
  const indicatorCodeFilter = opts.indicatorCode
    ? Prisma.sql`AND i.code = ${opts.indicatorCode}`
    : Prisma.empty;
  const indicatorIdFilter = opts.indicatorId
    ? Prisma.sql`AND m.indicator_id = ${opts.indicatorId}`
    : Prisma.empty;
  const scaleCodeFilter =
    opts.scaleCodes && opts.scaleCodes.length > 0
      ? Prisma.sql`AND s.code IN (${Prisma.join(opts.scaleCodes)})`
      : Prisma.empty;

  const rows = await prisma.$queryRaw<Row[]>(Prisma.sql`
    SELECT
      m.beneficiary_id  AS beneficiary_id,
      m.indicator_id    AS indicator_id,
      i.code            AS indicator_code,
      i.name            AS indicator_name,
      m.scale_id        AS scale_id,
      s.code            AS scale_code,
      s.kind            AS scale_kind,
      m.value_num       AS value_num,
      m.value_code      AS value_code,
      m.measured_on     AS measured_on
    FROM   measurement m
    JOIN   indicator i ON i.id = m.indicator_id AND i.soft_delete = false
    JOIN   measurement_scale s ON s.id = m.scale_id AND s.soft_delete = false
    WHERE  1=1
      ${officeJoin}
      ${indicatorCodeFilter}
      ${indicatorIdFilter}
      ${scaleCodeFilter}
    ORDER BY m.measured_on ASC
  `);

  return rows.map((r) => ({
    beneficiaryId: r.beneficiary_id,
    indicatorId: r.indicator_id,
    indicatorCode: r.indicator_code,
    indicatorName: r.indicator_name,
    scaleId: r.scale_id,
    scaleCode: r.scale_code,
    scaleKind: r.scale_kind,
    valueNum: r.value_num,
    valueCode: r.value_code,
    measuredOn: r.measured_on,
  }));
}

/**
 * Count of OPEN engagements per pathway (code + name),
 * office-scoped via the beneficiary relation.
 */
export async function engagementsByPathway(
  prisma: PrismaClient,
  opts: { officeIds?: string[] } = {},
): Promise<EngagementByPathwayRow[]> {
  type Row = { pathway_code: string; pathway_name: string; count: bigint };
  const officeJoin = officeSqlFragment(opts.officeIds, 'b');

  const rows = await prisma.$queryRaw<Row[]>(Prisma.sql`
    SELECT
      p.code  AS pathway_code,
      p.name  AS pathway_name,
      COUNT(e.id)::bigint AS count
    FROM   engagement e
    JOIN   pathway p ON p.id = e.pathway_id AND p.soft_delete = false
    JOIN   beneficiary b ON b.id = e.beneficiary_id AND b.soft_delete = false
    WHERE  e.soft_delete = false
      AND  e.engagement_status = 'open'
      ${officeJoin}
    GROUP BY p.code, p.name
    ORDER BY count DESC
  `);

  return rows.map((r) => ({
    pathwayCode: r.pathway_code,
    pathwayName: r.pathway_name,
    count: Number(r.count),
  }));
}
