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

  // Numeric aggregates: scan `value_text` rows where the text parses as a
  // finite number. We do the parsing in JS rather than CAST in SQL to keep
  // the schema (TEXT) intact and avoid index-blowing functional indexes.
  const numericRows = await ctx.prisma.form_field_value.findMany({
    where: { formId, valueText: { not: null } },
    select: { fieldKey: true, valueText: true },
    take: 50_000,
  });
  const numAcc = new Map<string, { count: number; sum: number; min: number; max: number }>();
  for (const r of numericRows) {
    if (!r.valueText) continue;
    const n = Number(r.valueText);
    if (!Number.isFinite(n)) continue;
    const cur = numAcc.get(r.fieldKey);
    if (!cur) {
      numAcc.set(r.fieldKey, { count: 1, sum: n, min: n, max: n });
    } else {
      cur.count += 1;
      cur.sum += n;
      if (n < cur.min) cur.min = n;
      if (n > cur.max) cur.max = n;
    }
  }
  const numerics = [...numAcc.entries()].map(([fieldKey, info]) => ({
    fieldKey,
    count: info.count,
    avg: info.count > 0 ? info.sum / info.count : null,
    min: info.count > 0 ? info.min : null,
    max: info.count > 0 ? info.max : null,
  }));

  return { formId, totals, perField, numerics };
}
