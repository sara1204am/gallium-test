// REQ-19: per-form analytics. Aggregates over `form_response` + `form_field_value`
// to produce counts, status breakdown, and per-field option distribution. The
// admin response browser consumes the same shape; the Report Designer
// datasource (REQ-19 integration) wraps these into a query result.

import type { RequestContext } from '../../http/context';
import { NotFoundError } from '../../http/errors';

export interface AnalyticsPayload {
  formId: string;
  totals: {
    all: number;
    submitted: number;
    drafts: number;
  };
  perField: Array<{
    fieldKey: string;
    distinct: number;
    topValues: Array<{ value: string; count: number }>;
  }>;
  numerics: Array<{
    fieldKey: string;
    count: number;
    avg: number | null;
    min: number | null;
    max: number | null;
    median: number | null;
  }>;
}

export async function getFormAnalytics(
  ctx: RequestContext,
  formId: string,
): Promise<AnalyticsPayload> {
  const form = await ctx.prisma.form_definition.findUnique({
    where: { id: formId },
    select: { id: true },
  });
  if (!form) throw new NotFoundError('form_not_found');

  const grouped = await ctx.prisma.form_response.groupBy({
    by: ['status'],
    where: { formDefinitionId: formId },
    _count: { _all: true },
  });
  const totals = { all: 0, submitted: 0, drafts: 0 };
  for (const g of grouped) {
    totals.all += g._count._all;
    if (g.status === 'submitted') totals.submitted += g._count._all;
    if (g.status === 'draft') totals.drafts += g._count._all;
  }

  // REQ-19 per-field distribution: top-5 codes per field by count.
  const distribution = await ctx.prisma.form_field_value.groupBy({
    by: ['fieldKey', 'code'],
    where: { formId, code: { not: null } },
    _count: { _all: true },
    orderBy: { _count: { code: 'desc' } },
    take: 200,
  });
  const perFieldMap = new Map<string, { distinct: Set<string>; topValues: Array<{ value: string; count: number }> }>();
  for (const row of distribution) {
    const code = row.code ?? '';
    if (!code) continue;
    const bucket = perFieldMap.get(row.fieldKey) ?? { distinct: new Set<string>(), topValues: [] };
    bucket.distinct.add(code);
    if (bucket.topValues.length < 5) {
      bucket.topValues.push({ value: code, count: row._count._all });
    }
    perFieldMap.set(row.fieldKey, bucket);
  }
  const perField = [...perFieldMap.entries()].map(([fieldKey, info]) => ({
    fieldKey,
    distinct: info.distinct.size,
    topValues: info.topValues,
  }));

  const numericRows = await ctx.prisma.$queryRaw<
    Array<{
      field_key: string;
      count: bigint;
      avg: number | null;
      min: number | null;
      max: number | null;
      median: number | null;
    }>
  >`
    SELECT
      field_key,
      COUNT(*) FILTER (WHERE value_text ~ '^-?[0-9]+(\\.[0-9]+)?$') AS count,
      AVG(value_text::NUMERIC) FILTER (WHERE value_text ~ '^-?[0-9]+(\\.[0-9]+)?$') AS avg,
      MIN(value_text::NUMERIC) FILTER (WHERE value_text ~ '^-?[0-9]+(\\.[0-9]+)?$') AS min,
      MAX(value_text::NUMERIC) FILTER (WHERE value_text ~ '^-?[0-9]+(\\.[0-9]+)?$') AS max,
      PERCENTILE_CONT(0.5) WITHIN GROUP (
        ORDER BY value_text::NUMERIC
      ) FILTER (WHERE value_text ~ '^-?[0-9]+(\\.[0-9]+)?$') AS median
    FROM form_field_value
    WHERE form_id = ${formId}
    GROUP BY field_key
    HAVING COUNT(*) FILTER (WHERE value_text ~ '^-?[0-9]+(\\.[0-9]+)?$') > 0
  `;

  const numerics = numericRows.map(row => ({
    fieldKey: row.field_key,
    count: Number(row.count),
    avg: row.avg !== null ? Number(row.avg) : null,
    min: row.min !== null ? Number(row.min) : null,
    max: row.max !== null ? Number(row.max) : null,
    median: row.median !== null ? Number(row.median) : null,
  }));

  return { formId, totals, perField, numerics };
}
