// DataBrowser stats: anomaly markers + data-quality % per column.
// Pure SQL aggregations — no LLM involvement, so no `ai_prompt_log` row.
// Office scope is enforced via the caller's `RequestContext.user.officeIds`;
// admins (`*`) skip the filter.
//
// SQL injection guard: model + column are validated against a hard-coded
// whitelist before being interpolated into `Prisma.sql`. Anything outside
// the whitelist throws BadRequestError BEFORE the query runs.
import { Prisma } from '@prisma/client';
import type { RequestContext } from '../http/context';
import { readPrisma } from '../db/read-client';
import { BadRequestError } from '../http/errors';

// (model → numeric / nullable columns) whitelist. Adding a new module to
// DataBrowser AI requires extending this map in code review.
const NUMERIC_COLUMNS: Record<string, string[]> = {
  beneficiary: [], // beneficiary has no numeric columns at Tier 3 launch
};
const ALL_COLUMNS: Record<string, string[]> = {
  beneficiary: [
    'first_name',
    'last_name',
    'email',
    'gender_ct',
    'grade_level',
    'city_ct',
    'teacher_ct',
    'birth_date',
    'photo',
    'status',
  ],
};

export type DataBrowserModel = keyof typeof ALL_COLUMNS;

export interface ColumnQuality {
  column: string;
  totalRows: number;
  nonNullRows: number;
  qualityPct: number; // 0..100
}

export interface ColumnAnomaly {
  column: string;
  // Only populated when the column is numeric. text/date columns return null.
  stddevSigma: number | null;
  mean: number | null;
  // Number of rows >3σ from the mean. NULL for non-numeric.
  outliers: number | null;
}

function ensureWhitelisted(model: string, column: string): void {
  const allowed = ALL_COLUMNS[model];
  if (!allowed || !allowed.includes(column)) {
    throw new BadRequestError('column_not_allowed', { model, column });
  }
}

function officeFilter(ctx: RequestContext): Prisma.Sql {
  const offices = ctx.user?.officeIds ?? [];
  if (offices.length === 0 || offices.includes('*')) return Prisma.sql`TRUE`;
  return Prisma.sql`office_id = ANY(${offices})`;
}

export async function quality(
  ctx: RequestContext,
  model: DataBrowserModel,
  columns: string[],
): Promise<ColumnQuality[]> {
  for (const c of columns) ensureWhitelisted(model, c);
  const tableIdent = Prisma.raw(`"${model}"`);
  const office = officeFilter(ctx);

  const results: ColumnQuality[] = [];
  for (const column of columns) {
    const ident = Prisma.raw(`"${column}"`);
    const rows = await readPrisma(ctx).$queryRaw<Array<{ total: bigint; non_null: bigint }>>(Prisma.sql`
      SELECT
        COUNT(*) AS total,
        COUNT(${ident}) AS non_null
      FROM ${tableIdent}
      WHERE soft_delete = FALSE AND ${office}
    `);
    const r = rows[0];
    const total = Number(r?.total ?? 0);
    const nonNull = Number(r?.non_null ?? 0);
    results.push({
      column,
      totalRows: total,
      nonNullRows: nonNull,
      qualityPct: total === 0 ? 0 : Math.round((nonNull / total) * 1000) / 10,
    });
  }
  return results;
}

export async function anomaly(
  ctx: RequestContext,
  model: DataBrowserModel,
  columns: string[],
): Promise<ColumnAnomaly[]> {
  for (const c of columns) ensureWhitelisted(model, c);
  const numeric = new Set(NUMERIC_COLUMNS[model] ?? []);
  const tableIdent = Prisma.raw(`"${model}"`);
  const office = officeFilter(ctx);

  const results: ColumnAnomaly[] = [];
  for (const column of columns) {
    if (!numeric.has(column)) {
      results.push({ column, stddevSigma: null, mean: null, outliers: null });
      continue;
    }
    const ident = Prisma.raw(`"${column}"`);
    const rows = await readPrisma(ctx).$queryRaw<Array<{ mean: number | null; stddev: number | null; outliers: bigint }>>(Prisma.sql`
      WITH stats AS (
        SELECT
          AVG(${ident})::float AS mean,
          STDDEV_SAMP(${ident})::float AS stddev
        FROM ${tableIdent}
        WHERE soft_delete = FALSE AND ${office} AND ${ident} IS NOT NULL
      )
      SELECT
        stats.mean,
        stats.stddev,
        (
          SELECT COUNT(*) FROM ${tableIdent} t
          WHERE t.soft_delete = FALSE AND ${office} AND t.${ident} IS NOT NULL
            AND stats.stddev IS NOT NULL
            AND ABS(t.${ident} - stats.mean) > 3 * stats.stddev
        ) AS outliers
      FROM stats
    `);
    const r = rows[0];
    results.push({
      column,
      mean: r?.mean ?? null,
      stddevSigma: r?.stddev ?? null,
      outliers: r ? Number(r.outliers) : 0,
    });
  }
  return results;
}
