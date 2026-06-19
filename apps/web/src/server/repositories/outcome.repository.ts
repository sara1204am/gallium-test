import type { Prisma, PrismaClient } from '@prisma/client';

type Tx = PrismaClient | Prisma.TransactionClient;

const nowEpoch = () => Math.floor(Date.now() / 1000);

// ── Row types ─────────────────────────────────────────────────────────────────

export interface MeasurementRow {
  id: string;
  indicatorId: string;
  beneficiaryId: string;
  officeId: string | null;
  scaleId: string;
  valueNum: number | null;
  valueCode: string | null;
  measuredOn: Date;
  sourceResponseId: string | null;
  sourceAssignmentId: string | null;
  sourceFieldName: string;
  sourceFormDefinitionId: string | null;
  createdAt: Date | null;
  updatedAt: number;
}

export interface IndicatorRow {
  id: string;
  code: string;
  name: string;
  nameTranslations: unknown;
  domain: string | null;
  scaleId: string;
  /** Populated when the indicator is fetched via listIndicators (which includes the scale join). */
  scaleCode?: string;
  scaleName?: string;
  status: boolean;
  softDelete: boolean;
  createdAt: Date | null;
  updatedAt: number;
}

export interface ScaleRow {
  id: string;
  code: string;
  name: string;
  nameTranslations: unknown;
  kind: string;
  softDelete: boolean;
  createdAt: Date | null;
  updatedAt: number;
}

export interface ScaleOptionRow {
  id: string;
  scaleId: string;
  code: string;
  label: string;
  labelTranslations: unknown;
  rank: number | null;
  isNA: boolean;
  sortOrder: number;
}

export interface BindingRow {
  id: string;
  formDefinitionId: string;
  fieldName: string;
  indicatorId: string;
  scaleId: string;
  valueMap: unknown;
  softDelete: boolean;
  createdAt: Date | null;
  updatedAt: number;
}

// ── Measurements ──────────────────────────────────────────────────────────────

export function listMeasurements(
  tx: Tx,
  beneficiaryId: string,
  indicatorId?: string,
): Promise<MeasurementRow[]> {
  return tx.measurement.findMany({
    where: {
      beneficiaryId,
      ...(indicatorId ? { indicatorId } : {}),
    },
    orderBy: { measuredOn: 'desc' },
  });
}

// ── Scales ────────────────────────────────────────────────────────────────────

export function listScales(tx: Tx): Promise<ScaleRow[]> {
  return tx.measurement_scale.findMany({
    where: { softDelete: false },
    orderBy: { name: 'asc' },
  });
}

export async function findScaleById(
  tx: Tx,
  id: string,
): Promise<(ScaleRow & { options: ScaleOptionRow[] }) | null> {
  const row = await tx.measurement_scale.findFirst({
    where: { id, softDelete: false },
    include: { options: { orderBy: { sortOrder: 'asc' } } },
  });
  return row as (ScaleRow & { options: ScaleOptionRow[] }) | null;
}

// ── Scale options ─────────────────────────────────────────────────────────────

export interface ScaleOptionCreateData {
  scaleId: string;
  code: string;
  label: string;
  labelTranslations?: Prisma.NullableJsonNullValueInput | Prisma.InputJsonValue;
  rank?: number | null;
  isNA?: boolean;
  sortOrder: number;
}

export interface ScaleOptionUpdateData {
  label?: string;
  labelTranslations?: Prisma.NullableJsonNullValueInput | Prisma.InputJsonValue;
  rank?: number | null;
  isNA?: boolean;
  sortOrder?: number;
}

export function findScaleOptionById(
  tx: Tx,
  id: string,
): Promise<ScaleOptionRow | null> {
  return tx.scale_option.findFirst({
    where: { id, softDelete: false },
  }) as Promise<ScaleOptionRow | null>;
}

export async function checkScaleOptionCodeExists(
  tx: Tx,
  scaleId: string,
  code: string,
  excludeId?: string,
): Promise<boolean> {
  const row = await tx.scale_option.findFirst({
    where: {
      scaleId,
      code,
      softDelete: false,
      ...(excludeId ? { NOT: { id: excludeId } } : {}),
    },
    select: { id: true },
  });
  return row !== null;
}

export function createScaleOption(
  tx: Tx,
  data: ScaleOptionCreateData,
): Promise<ScaleOptionRow> {
  return tx.scale_option.create({
    data: { ...data, updatedAt: nowEpoch() },
  }) as Promise<ScaleOptionRow>;
}

export function updateScaleOption(
  tx: Tx,
  id: string,
  data: ScaleOptionUpdateData,
): Promise<ScaleOptionRow> {
  return tx.scale_option.update({
    where: { id },
    data: { ...data, updatedAt: nowEpoch() },
  }) as Promise<ScaleOptionRow>;
}

export function softDeleteScaleOption(tx: Tx, id: string): Promise<ScaleOptionRow> {
  return tx.scale_option.update({
    where: { id },
    data: { softDelete: true, updatedAt: nowEpoch() },
  }) as Promise<ScaleOptionRow>;
}

// ── Indicators ────────────────────────────────────────────────────────────────

export async function listIndicators(
  tx: Tx,
  params: { cursor?: string; limit: number; search?: string },
): Promise<{ rows: IndicatorRow[]; nextCursor?: string; total: number }> {
  const where: Prisma.indicatorWhereInput = {
    softDelete: false,
    ...(params.search
      ? { OR: [{ code: { contains: params.search } }, { name: { contains: params.search } }] }
      : {}),
  };
  const [rows, total] = await Promise.all([
    tx.indicator.findMany({
      where,
      orderBy: { name: 'asc' },
      take: params.limit + 1,
      ...(params.cursor ? { cursor: { id: params.cursor }, skip: 1 } : {}),
      include: { scale: { select: { code: true, name: true } } },
    }),
    tx.indicator.count({ where }),
  ]);
  let nextCursor: string | undefined;
  if (rows.length > params.limit) nextCursor = rows.pop()!.id;
  return {
    rows: rows.map((r) => ({
      ...(r as unknown as IndicatorRow),
      scaleCode: r.scale?.code,
      scaleName: r.scale?.name,
    })),
    nextCursor,
    total,
  };
}

export function findIndicatorById(tx: Tx, id: string): Promise<IndicatorRow | null> {
  return tx.indicator.findFirst({ where: { id, softDelete: false } }) as Promise<IndicatorRow | null>;
}

export function checkIndicatorCodeExists(tx: Tx, code: string): Promise<boolean> {
  return tx.indicator.findUnique({ where: { code }, select: { id: true } }).then((r) => r !== null);
}

export function createIndicator(tx: Tx, data: Prisma.indicatorCreateInput): Promise<IndicatorRow> {
  return tx.indicator.create({ data: { ...data, updatedAt: nowEpoch() } }) as Promise<IndicatorRow>;
}

export function updateIndicator(
  tx: Tx,
  id: string,
  data: Prisma.indicatorUpdateInput,
): Promise<IndicatorRow> {
  return tx.indicator.update({
    where: { id },
    data: { ...data, updatedAt: nowEpoch() },
  }) as Promise<IndicatorRow>;
}

export function softDeleteIndicator(tx: Tx, id: string): Promise<IndicatorRow> {
  return tx.indicator.update({
    where: { id },
    data: { softDelete: true, status: false, updatedAt: nowEpoch() },
  }) as Promise<IndicatorRow>;
}

// ── Bindings ──────────────────────────────────────────────────────────────────

export async function listBindings(
  tx: Tx,
  params: { formDefinitionId?: string; cursor?: string; limit: number },
): Promise<{ rows: BindingRow[]; nextCursor?: string; total: number }> {
  const where: Prisma.indicator_field_bindingWhereInput = {
    softDelete: false,
    ...(params.formDefinitionId ? { formDefinitionId: params.formDefinitionId } : {}),
  };
  const [rows, total] = await Promise.all([
    tx.indicator_field_binding.findMany({
      where,
      orderBy: { fieldName: 'asc' },
      take: params.limit + 1,
      ...(params.cursor ? { cursor: { id: params.cursor }, skip: 1 } : {}),
    }),
    tx.indicator_field_binding.count({ where }),
  ]);
  let nextCursor: string | undefined;
  if (rows.length > params.limit) nextCursor = rows.pop()!.id;
  return { rows: rows as BindingRow[], nextCursor, total };
}

export function findBindingById(tx: Tx, id: string): Promise<BindingRow | null> {
  return tx.indicator_field_binding.findFirst({
    where: { id, softDelete: false },
  }) as Promise<BindingRow | null>;
}

export function createBinding(
  tx: Tx,
  data: Prisma.indicator_field_bindingCreateInput,
): Promise<BindingRow> {
  return tx.indicator_field_binding.create({
    data: { ...data, updatedAt: nowEpoch() },
  }) as Promise<BindingRow>;
}

export function updateBinding(
  tx: Tx,
  id: string,
  data: Prisma.indicator_field_bindingUpdateInput,
): Promise<BindingRow> {
  return tx.indicator_field_binding.update({
    where: { id },
    data: { ...data, updatedAt: nowEpoch() },
  }) as Promise<BindingRow>;
}

export function softDeleteBinding(tx: Tx, id: string): Promise<BindingRow> {
  return tx.indicator_field_binding.update({
    where: { id },
    data: { softDelete: true, updatedAt: nowEpoch() },
  }) as Promise<BindingRow>;
}
