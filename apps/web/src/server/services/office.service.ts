import type { OfficeType } from '@prisma/client';
import type { RequestContext } from '../http/context';
import { BadRequestError, ConflictError, ForbiddenError, NotFoundError } from '../http/errors';
import { enforce } from '../auth/acl';
import type { OperatingHours } from '../http/schemas/office';
import {
  findAllOffices,
  findOfficeById,
  listOffices,
  checkCodeExists,
  createOffice,
  updateOffice,
  softDeleteOffice,
  getAncestorIds,
  findTrashedOffices,
  findOfficeByIdIncludingDeleted,
  restoreOffice,
  type OfficeRow,
  type OfficeListParams,
} from '../repositories/office.repository';

export type { OfficeRow };

export interface OfficeNode extends OfficeRow {
  children: OfficeNode[];
}

export interface OfficeCreateInput {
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
  hours?: OperatingHours[] | null;
  phone?: string;
  notes?: string;
  parentId?: string;
}

export interface OfficeUpdateInput {
  name?: string;
  code?: string;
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
  hours?: OperatingHours[] | null;
  phone?: string;
  notes?: string;
  status?: boolean;
}

function buildTree(rows: OfficeRow[]): OfficeNode[] {
  const map = new Map<string, OfficeNode>();
  for (const r of rows) map.set(r.id, { ...r, children: [] });

  const roots: OfficeNode[] = [];
  for (const node of map.values()) {
    const parentId = node.officeDependencyId;
    if (parentId && map.has(parentId)) {
      map.get(parentId)?.children.push(node);
    } else {
      roots.push(node);
    }
  }
  return roots;
}

async function requireOfficeWrite(ctx: RequestContext, officeId?: string): Promise<void> {
  if (!ctx.user) throw new ForbiddenError();
  const canWriteAll = await enforce(ctx.user.roles, 'office:*', 'write');
  if (canWriteAll) return;
  if (officeId) {
    const canWriteOne = await enforce(ctx.user.roles, `office:${officeId}`, 'write');
    if (canWriteOne) return;
    if (ctx.user.officeIds.includes(officeId)) return;
  }
  throw new ForbiddenError('office_write_denied');
}

export async function listOfficeTreeService(ctx: RequestContext): Promise<OfficeNode[]> {
  if (!ctx.user) throw new ForbiddenError();
  const canReadAll = await enforce(ctx.user.roles, 'office:*', 'read');
  const rows = canReadAll
    ? await findAllOffices(ctx.prisma)
    : await findAllOffices(ctx.prisma, { officeIds: ctx.user.officeIds });
  return buildTree(rows);
}

export async function listOfficesFlatService(
  ctx: RequestContext,
  params: OfficeListParams,
): Promise<{ rows: OfficeRow[]; nextCursor: string | undefined; total: number }> {
  if (!ctx.user) throw new ForbiddenError();
  const canReadAll = await enforce(ctx.user.roles, 'office:*', 'read');
  const scopedParams: OfficeListParams = canReadAll
    ? params
    : { ...params, officeIds: ctx.user.officeIds };
  return listOffices(ctx.prisma, scopedParams);
}

export async function getOfficeService(ctx: RequestContext, id: string): Promise<OfficeRow> {
  if (!ctx.user) throw new ForbiddenError();
  const canReadAll = await enforce(ctx.user.roles, 'office:*', 'read');
  if (!canReadAll && !ctx.user.officeIds.includes(id)) {
    throw new ForbiddenError('office_read_denied');
  }
  const row = await findOfficeById(ctx.prisma, id);
  if (!row) throw new NotFoundError(`Office ${id} not found`);
  return row;
}

export async function createOfficeService(
  ctx: RequestContext,
  input: OfficeCreateInput,
): Promise<OfficeRow> {
  await requireOfficeWrite(ctx);
  if (await checkCodeExists(ctx.prisma, input.code)) {
    throw new ConflictError('code_taken');
  }
  if (input.parentId) {
    const parent = await findOfficeById(ctx.prisma, input.parentId);
    if (!parent) throw new NotFoundError('parent_not_found');
  }
  const row = await createOffice(ctx.prisma, {
    name: input.name,
    code: input.code,
    typeId: input.typeId,
    icon: input.icon,
    countryCt: input.countryCt,
    address: input.address,
    addressStreet: input.addressStreet,
    addressPostalCode: input.addressPostalCode,
    addressCity: input.addressCity,
    addressCountry: input.addressCountry,
    regionCt: input.regionCt,
    cityCt: input.cityCt,
    gpsCoordinates: input.gpsCoordinates,
    hours: input.hours ?? undefined,
    phone: input.phone,
    notes: input.notes,
    officeDependencyId: input.parentId,
  });
  ctx.logger.info({ id: row.id, code: row.code }, 'office.create');
  return row;
}

export async function updateOfficeService(
  ctx: RequestContext,
  id: string,
  input: OfficeUpdateInput,
): Promise<OfficeRow> {
  await requireOfficeWrite(ctx, id);
  const existing = await findOfficeById(ctx.prisma, id);
  if (!existing) throw new NotFoundError(`Office ${id} not found`);
  if (input.code && input.code !== existing.code) {
    if (await checkCodeExists(ctx.prisma, input.code, id)) {
      throw new ConflictError('code_taken');
    }
  }
  const row = await updateOffice(ctx.prisma, id, {
    name: input.name,
    code: input.code,
    typeId: input.typeId,
    icon: input.icon,
    countryCt: input.countryCt,
    address: input.address,
    addressStreet: input.addressStreet,
    addressPostalCode: input.addressPostalCode,
    addressCity: input.addressCity,
    addressCountry: input.addressCountry,
    regionCt: input.regionCt,
    cityCt: input.cityCt,
    gpsCoordinates: input.gpsCoordinates,
    hours: input.hours ?? undefined,
    phone: input.phone,
    notes: input.notes,
    status: input.status,
  });
  ctx.logger.info({ id, changes: Object.keys(input) }, 'office.update');
  return row;
}

export async function moveOfficeService(
  ctx: RequestContext,
  id: string,
  newParentId: string | null,
): Promise<OfficeRow> {
  await requireOfficeWrite(ctx, id);
  const existing = await findOfficeById(ctx.prisma, id);
  if (!existing) throw new NotFoundError(`Office ${id} not found`);

  if (newParentId) {
    const parent = await findOfficeById(ctx.prisma, newParentId);
    if (!parent) throw new NotFoundError('parent_not_found');
    // Cycle check: walk ancestors of newParentId; if we reach id → cycle
    const ancestors = await getAncestorIds(ctx.prisma, newParentId);
    if (newParentId === id || ancestors.includes(id)) {
      throw new BadRequestError('cycle_detected');
    }
  }

  const row = await updateOffice(ctx.prisma, id, { officeDependencyId: newParentId });
  ctx.logger.info({ id, newParentId }, 'office.move');
  return row;
}

export async function deleteOfficeService(ctx: RequestContext, id: string): Promise<void> {
  await requireOfficeWrite(ctx, id);
  // Look up including already-trashed rows so a repeated delete is idempotent
  // (returns 200) instead of throwing. `findOfficeById` filters out softDelete,
  // so a second delete would otherwise 404 with a non-standard error code and
  // surface a confusing generic "An error occurred." to the user.
  const existing = await findOfficeByIdIncludingDeleted(ctx.prisma, id);
  if (!existing) throw new NotFoundError('not_found');
  if (existing.softDelete) return; // already in trash — no-op
  await softDeleteOffice(ctx.prisma, id);
  ctx.logger.info({ id }, 'office.softDelete');
}

export async function listTrashService(ctx: RequestContext): Promise<OfficeRow[]> {
  if (!ctx.user) throw new ForbiddenError();
  const canReadAll = await enforce(ctx.user.roles, 'office:*', 'read');
  return canReadAll
    ? findTrashedOffices(ctx.prisma)
    : findTrashedOffices(ctx.prisma, { officeIds: ctx.user.officeIds });
}

export async function restoreOfficeService(ctx: RequestContext, id: string): Promise<OfficeRow> {
  await requireOfficeWrite(ctx, id);
  const existing = await findOfficeByIdIncludingDeleted(ctx.prisma, id);
  if (!existing) throw new NotFoundError(`Office ${id} not found`);
  const row = await restoreOffice(ctx.prisma, id);
  ctx.logger.info({ id }, 'office.restore');
  return row;
}

export interface OfficeStats {
  beneficiaryCount: number;
  documentCount: number;
  aiUsageCurrentMonthUsd: number;
  aiMonthlyLimitUsd: number;
}

export async function getOfficeStatsService(ctx: RequestContext, id: string): Promise<OfficeStats> {
  if (!ctx.user) throw new ForbiddenError();
  const canReadAll = await enforce(ctx.user.roles, 'office:*', 'read');
  if (!canReadAll && !ctx.user.officeIds.includes(id)) throw new ForbiddenError('office_read_denied');
  const office = await findOfficeById(ctx.prisma, id);
  if (!office) throw new NotFoundError(`Office ${id} not found`);

  const [beneficiaryCount, documentCount, spendRows] = await Promise.all([
    ctx.prisma.beneficiary.count({ where: { officeId: id, softDelete: false } }),
    ctx.prisma.dms.count({ where: { officeId: id, softDelete: false } }),
    ctx.prisma.$queryRaw<Array<{ usd_estimate: unknown }>>`
      SELECT usd_estimate FROM ai_spend_monthly
      WHERE office_id = ${id} AND month = date_trunc('month', now())
    `,
  ]);

  const usd = spendRows[0]?.usd_estimate;
  const aiUsageCurrentMonthUsd = usd == null ? 0 : Number(usd);

  return {
    beneficiaryCount,
    documentCount,
    aiUsageCurrentMonthUsd,
    aiMonthlyLimitUsd: office.aiMonthlyLimitUsd,
  };
}
