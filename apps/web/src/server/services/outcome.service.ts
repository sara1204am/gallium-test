// REQ-D: Outcome measurement service. Provides read/write operations for
// indicators, measurement scales, bindings, and beneficiary measurements.
//
// Authorization:
//   - CRUD on indicators/bindings: outcome:* write/read enforced via ACL.
//   - Beneficiary measurements: assertBeneficiaryAccess (office-scoped).

import { Prisma } from '@prisma/client';
import type { RequestContext } from '../http/context';
import { ConflictError, ForbiddenError, NotFoundError } from '../http/errors';
import { enforce } from '../auth/acl';
import { assertBeneficiaryAccess } from './beneficiary-access';
import * as repo from '../repositories/outcome.repository';
import type {
  IndicatorCreateInput,
  IndicatorUpdateInput,
  BindingCreateInput,
  BindingUpdateInput,
  ScaleOptionCreateInput,
  ScaleOptionUpdateInput,
} from '../http/schemas/outcome';

// ── DTOs ─────────────────────────────────────────────────────────────────────

export interface MeasurementDto {
  id: string;
  indicatorId: string;
  indicatorCode: string;
  indicatorName: string;
  scaleId: string;
  scaleCode: string;
  valueNum: number | null;
  valueCode: string | null;
  measuredOn: string;
  sourceFieldName: string;
  sourceFormDefinitionId: string | null;
}

export interface TrendPoint {
  measuredOn: string;
  valueNum: number | null;
  valueCode: string | null;
}

export interface IndicatorTrend {
  indicatorId: string;
  indicatorCode: string;
  indicatorName: string;
  scaleId: string;
  scaleCode: string;
  points: TrendPoint[];
  initial: TrendPoint | null;
  latest: TrendPoint | null;
  delta: number | null;
}

export interface BeneficiarySummaryItem {
  indicatorId: string;
  indicatorCode: string;
  indicatorName: string;
  latestValueCode: string | null;
  latestMeasuredOn: string | null;
  count: number;
}

// ── Auth helpers ──────────────────────────────────────────────────────────────

async function requireOutcomeWrite(ctx: RequestContext): Promise<void> {
  if (!ctx.user) throw new ForbiddenError();
  if (await enforce(ctx.user.roles, 'outcome:*', 'write')) return;
  throw new ForbiddenError('outcome_write_denied');
}

async function requireOutcomeRead(ctx: RequestContext): Promise<void> {
  if (!ctx.user) throw new ForbiddenError();
  if (await enforce(ctx.user.roles, 'outcome:*', 'read')) return;
  throw new ForbiddenError('outcome_read_denied');
}

export { requireOutcomeWrite as requireOutcomeWrite, requireOutcomeRead as requireOutcomeRead };

// ── Beneficiary measurement queries ──────────────────────────────────────────

export async function listMeasurementsForBeneficiary(
  ctx: RequestContext,
  beneficiaryId: string,
  opts: { indicatorId?: string },
): Promise<MeasurementDto[]> {
  await assertBeneficiaryAccess(ctx, beneficiaryId, 'read');

  const measurements = await repo.listMeasurements(ctx.prisma, beneficiaryId, opts.indicatorId);
  if (measurements.length === 0) return [];

  // Fetch distinct indicators and scales for the join
  const indicatorIds = [...new Set(measurements.map((m) => m.indicatorId))];
  const scaleIds = [...new Set(measurements.map((m) => m.scaleId))];

  const [indicators, scales] = await Promise.all([
    ctx.prisma.indicator.findMany({ where: { id: { in: indicatorIds } }, select: { id: true, code: true, name: true } }),
    ctx.prisma.measurement_scale.findMany({ where: { id: { in: scaleIds } }, select: { id: true, code: true } }),
  ]);

  const indicatorMap = new Map(indicators.map((i) => [i.id, i]));
  const scaleMap = new Map(scales.map((s) => [s.id, s]));

  return measurements.map((m) => {
    const indicator = indicatorMap.get(m.indicatorId);
    const scale = scaleMap.get(m.scaleId);
    return {
      id: m.id,
      indicatorId: m.indicatorId,
      indicatorCode: indicator?.code ?? '',
      indicatorName: indicator?.name ?? '',
      scaleId: m.scaleId,
      scaleCode: scale?.code ?? '',
      valueNum: m.valueNum,
      valueCode: m.valueCode,
      measuredOn: m.measuredOn.toISOString(),
      sourceFieldName: m.sourceFieldName,
      sourceFormDefinitionId: m.sourceFormDefinitionId,
    };
  });
}

export async function indicatorTrendForBeneficiary(
  ctx: RequestContext,
  beneficiaryId: string,
): Promise<IndicatorTrend[]> {
  await assertBeneficiaryAccess(ctx, beneficiaryId, 'read');

  const measurements = await repo.listMeasurements(ctx.prisma, beneficiaryId);
  if (measurements.length === 0) return [];

  const indicatorIds = [...new Set(measurements.map((m) => m.indicatorId))];
  const scaleIds = [...new Set(measurements.map((m) => m.scaleId))];

  const [indicators, scales] = await Promise.all([
    ctx.prisma.indicator.findMany({
      where: { id: { in: indicatorIds } },
      select: { id: true, code: true, name: true },
    }),
    ctx.prisma.measurement_scale.findMany({
      where: { id: { in: scaleIds } },
      select: { id: true, code: true, kind: true },
    }),
  ]);

  const indicatorMap = new Map(indicators.map((i) => [i.id, i]));
  const scaleMap = new Map(scales.map((s) => [s.id, s]));

  // Group measurements by indicatorId+scaleId
  const groups = new Map<string, typeof measurements>();
  for (const m of measurements) {
    const key = `${m.indicatorId}::${m.scaleId}`;
    const group = groups.get(key);
    if (group) {
      group.push(m);
    } else {
      groups.set(key, [m]);
    }
  }

  const trends: IndicatorTrend[] = [];
  for (const [, group] of groups) {
    // Sort by measuredOn ascending for trend computation
    const sorted = [...group].sort((a, b) => a.measuredOn.getTime() - b.measuredOn.getTime());
    const points: TrendPoint[] = sorted.map((m) => ({
      measuredOn: m.measuredOn.toISOString(),
      valueNum: m.valueNum,
      valueCode: m.valueCode,
    }));

    // sorted is always non-empty (group comes from existing measurements)
    // biome-ignore lint/style/noNonNullAssertion: group always has >= 1 element
    const first = sorted[0]!;
    // biome-ignore lint/style/noNonNullAssertion: group always has >= 1 element
    const last = sorted[sorted.length - 1]!;
    const indicator = indicatorMap.get(first.indicatorId);
    const scale = scaleMap.get(first.scaleId);

    const initial: TrendPoint = {
      measuredOn: first.measuredOn.toISOString(),
      valueNum: first.valueNum,
      valueCode: first.valueCode,
    };
    const latest: TrendPoint = {
      measuredOn: last.measuredOn.toISOString(),
      valueNum: last.valueNum,
      valueCode: last.valueCode,
    };

    // Delta only for ordinal scales when both endpoints have numeric values
    let delta: number | null = null;
    if (
      scale?.kind === 'ordinal' &&
      latest.valueNum != null &&
      initial.valueNum != null
    ) {
      delta = latest.valueNum - initial.valueNum;
    }

    trends.push({
      indicatorId: first.indicatorId,
      indicatorCode: indicator?.code ?? '',
      indicatorName: indicator?.name ?? '',
      scaleId: first.scaleId,
      scaleCode: scale?.code ?? '',
      points,
      initial,
      latest,
      delta,
    });
  }

  return trends;
}

export async function summaryForBeneficiary(
  ctx: RequestContext,
  beneficiaryId: string,
): Promise<BeneficiarySummaryItem[]> {
  await assertBeneficiaryAccess(ctx, beneficiaryId, 'read');

  const measurements = await repo.listMeasurements(ctx.prisma, beneficiaryId);
  if (measurements.length === 0) return [];

  const indicatorIds = [...new Set(measurements.map((m) => m.indicatorId))];
  const indicators = await ctx.prisma.indicator.findMany({
    where: { id: { in: indicatorIds } },
    select: { id: true, code: true, name: true },
  });
  const indicatorMap = new Map(indicators.map((i) => [i.id, i]));

  // Group by indicatorId: find latest + count
  const groupMap = new Map<
    string,
    { latest: (typeof measurements)[0]; count: number }
  >();
  for (const m of measurements) {
    const existing = groupMap.get(m.indicatorId);
    if (!existing) {
      groupMap.set(m.indicatorId, { latest: m, count: 1 });
    } else {
      existing.count += 1;
      // measurements are ordered desc by measuredOn from the repo
      // so the first one we see is already the latest
    }
  }

  return Array.from(groupMap.entries()).map(([indicatorId, { latest, count }]) => {
    const indicator = indicatorMap.get(indicatorId);
    return {
      indicatorId,
      indicatorCode: indicator?.code ?? '',
      indicatorName: indicator?.name ?? '',
      latestValueCode: latest.valueCode,
      latestMeasuredOn: latest.measuredOn.toISOString(),
      count,
    };
  });
}

// ── Indicator CRUD ────────────────────────────────────────────────────────────

export async function listIndicatorsService(
  ctx: RequestContext,
  params: { cursor?: string; limit: number; search?: string },
) {
  await requireOutcomeRead(ctx);
  return repo.listIndicators(ctx.prisma, params);
}

export async function getIndicatorService(ctx: RequestContext, id: string) {
  await requireOutcomeRead(ctx);
  const row = await repo.findIndicatorById(ctx.prisma, id);
  if (!row) throw new NotFoundError('indicator_not_found');
  return row;
}

export async function createIndicatorService(
  ctx: RequestContext,
  input: IndicatorCreateInput,
) {
  await requireOutcomeWrite(ctx);
  if (await repo.checkIndicatorCodeExists(ctx.prisma, input.code)) {
    throw new ConflictError('indicator_code_taken');
  }
  return repo.createIndicator(ctx.prisma, input as never);
}

export async function updateIndicatorService(
  ctx: RequestContext,
  id: string,
  input: IndicatorUpdateInput,
) {
  await requireOutcomeWrite(ctx);
  const existing = await repo.findIndicatorById(ctx.prisma, id);
  if (!existing) throw new NotFoundError('indicator_not_found');
  return repo.updateIndicator(ctx.prisma, id, input as never);
}

export async function deleteIndicatorService(ctx: RequestContext, id: string) {
  await requireOutcomeWrite(ctx);
  const existing = await repo.findIndicatorById(ctx.prisma, id);
  if (!existing) throw new NotFoundError('indicator_not_found');
  return repo.softDeleteIndicator(ctx.prisma, id);
}

// ── Scale queries (read-only; scales are admin-managed via DB/migrations) ─────

export async function listScalesService(ctx: RequestContext) {
  await requireOutcomeRead(ctx);
  return repo.listScales(ctx.prisma);
}

export async function getScaleService(ctx: RequestContext, id: string) {
  await requireOutcomeRead(ctx);
  const row = await repo.findScaleById(ctx.prisma, id);
  if (!row) throw new NotFoundError('scale_not_found');
  return row;
}

// ── Scale option CRUD ─────────────────────────────────────────────────────────

export async function createScaleOptionService(
  ctx: RequestContext,
  scaleId: string,
  input: ScaleOptionCreateInput,
) {
  await requireOutcomeWrite(ctx);
  const scale = await repo.findScaleById(ctx.prisma, scaleId);
  if (!scale) throw new NotFoundError('scale_not_found');
  if (await repo.checkScaleOptionCodeExists(ctx.prisma, scaleId, input.code)) {
    throw new ConflictError('scale_option_code_taken');
  }
  return repo.createScaleOption(ctx.prisma, {
    scaleId,
    code: input.code,
    label: input.label,
    ...(input.labelTranslations !== undefined
      ? { labelTranslations: (input.labelTranslations ?? Prisma.DbNull) as Prisma.NullableJsonNullValueInput | Prisma.InputJsonValue }
      : {}),
    rank: input.rank ?? null,
    isNA: input.isNA ?? false,
    sortOrder: input.sortOrder,
  });
}

export async function updateScaleOptionService(
  ctx: RequestContext,
  scaleId: string,
  optionId: string,
  input: ScaleOptionUpdateInput,
) {
  await requireOutcomeWrite(ctx);
  const existing = await repo.findScaleOptionById(ctx.prisma, optionId);
  if (!existing || existing.scaleId !== scaleId) throw new NotFoundError('scale_option_not_found');
  return repo.updateScaleOption(ctx.prisma, optionId, {
    label: input.label,
    ...(input.labelTranslations !== undefined
      ? { labelTranslations: (input.labelTranslations ?? Prisma.DbNull) as Prisma.NullableJsonNullValueInput | Prisma.InputJsonValue }
      : {}),
    rank: input.rank ?? null,
    isNA: input.isNA,
    sortOrder: input.sortOrder,
  });
}

export async function deleteScaleOptionService(
  ctx: RequestContext,
  scaleId: string,
  optionId: string,
) {
  await requireOutcomeWrite(ctx);
  const existing = await repo.findScaleOptionById(ctx.prisma, optionId);
  if (!existing || existing.scaleId !== scaleId) throw new NotFoundError('scale_option_not_found');
  return repo.softDeleteScaleOption(ctx.prisma, optionId);
}

// ── Binding CRUD ──────────────────────────────────────────────────────────────

export async function listBindingsService(
  ctx: RequestContext,
  params: { formDefinitionId?: string; cursor?: string; limit: number },
) {
  await requireOutcomeRead(ctx);
  return repo.listBindings(ctx.prisma, params);
}

export async function getBindingService(ctx: RequestContext, id: string) {
  await requireOutcomeRead(ctx);
  const row = await repo.findBindingById(ctx.prisma, id);
  if (!row) throw new NotFoundError('binding_not_found');
  return row;
}

export async function createBindingService(
  ctx: RequestContext,
  input: BindingCreateInput,
) {
  await requireOutcomeWrite(ctx);
  return repo.createBinding(ctx.prisma, input as never);
}

export async function updateBindingService(
  ctx: RequestContext,
  id: string,
  input: BindingUpdateInput,
) {
  await requireOutcomeWrite(ctx);
  const existing = await repo.findBindingById(ctx.prisma, id);
  if (!existing) throw new NotFoundError('binding_not_found');
  return repo.updateBinding(ctx.prisma, id, input as never);
}

export async function deleteBindingService(ctx: RequestContext, id: string) {
  await requireOutcomeWrite(ctx);
  const existing = await repo.findBindingById(ctx.prisma, id);
  if (!existing) throw new NotFoundError('binding_not_found');
  return repo.softDeleteBinding(ctx.prisma, id);
}
