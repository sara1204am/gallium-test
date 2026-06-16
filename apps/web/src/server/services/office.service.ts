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

/**
 * Block disabling/deleting an office that still has active dependents — active
 * user_office memberships, non-deleted beneficiaries, or active direct child
 * offices. Computes ALL THREE counts and throws a single ConflictError carrying
 * the breakdown in `details` (so callers don't orphan related records).
 *
 * D3: a direct-children check is enough — disabling a child is itself blocked by
 * ITS children, so a subtree disables bottom-up.
 */
async function assertOfficeHasNoActiveDependents(ctx: RequestContext, id: string): Promise<void> {
  const [users, beneficiaries, children] = await Promise.all([
    ctx.prisma.user_office.count({ where: { officeId: id, softDelete: false, status: true } }),
    ctx.prisma.beneficiary.count({ where: { officeId: id, softDelete: false } }),
    ctx.prisma.office.count({ where: { officeDependencyId: id, softDelete: false, status: true } }),
  ]);
  if (users > 0 || beneficiaries > 0 || children > 0) {
    throw new ConflictError('office_has_dependents', { users, beneficiaries, children });
  }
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
  // Codes are case-insensitive; normalize to upper-case so uniqueness and
  // lookups are consistent regardless of how the client cased the input.
  const code = input.code.trim().toUpperCase();
  if (await checkCodeExists(ctx.prisma, code)) {
    throw new ConflictError('code_taken');
  }
  if (input.parentId) {
    const parent = await findOfficeById(ctx.prisma, input.parentId);
    if (!parent) throw new NotFoundError('parent_not_found');
  }
  const row = await createOffice(ctx.prisma, {
    name: input.name,
    code,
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
  // Codes are case-insensitive; normalize to upper-case (see createOfficeService).
  const code = input.code ? input.code.trim().toUpperCase() : undefined;
  if (code && code !== existing.code) {
    if (await checkCodeExists(ctx.prisma, code, id)) {
      throw new ConflictError('code_taken');
    }
  }
  // Block disabling an office that still has active users / beneficiaries / sub-offices.
  if (input.status === false && existing.status === true) {
    await assertOfficeHasNoActiveDependents(ctx, id);
  }
  const row = await updateOffice(ctx.prisma, id, {
    name: input.name,
    code,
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
  // Block deleting an office that still has active users / beneficiaries / sub-offices.
  await assertOfficeHasNoActiveDependents(ctx, id);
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
  contactCount: number;
  /** Active user_office memberships — drives the disable-guard preventive UI. */
  userCount: number;
  /** Active direct child offices — drives the disable-guard preventive UI. */
  childCount: number;
}

export async function getOfficeStatsService(ctx: RequestContext, id: string): Promise<OfficeStats> {
  if (!ctx.user) throw new ForbiddenError();
  const canReadAll = await enforce(ctx.user.roles, 'office:*', 'read');
  if (!canReadAll && !ctx.user.officeIds.includes(id)) throw new ForbiddenError('office_read_denied');
  const office = await findOfficeById(ctx.prisma, id);
  if (!office) throw new NotFoundError(`Office ${id} not found`);

  const [beneficiaryCount, documentCount, contactCount, userCount, childCount] = await Promise.all([
    ctx.prisma.beneficiary.count({ where: { officeId: id, softDelete: false } }),
    ctx.prisma.dms.count({ where: { officeId: id, softDelete: false } }),
    ctx.prisma.address_book.count({ where: { officeId: id, softDelete: false, mergedIntoId: null } }),
    ctx.prisma.user_office.count({ where: { officeId: id, softDelete: false, status: true } }),
    ctx.prisma.office.count({ where: { officeDependencyId: id, softDelete: false, status: true } }),
  ]);

  return {
    beneficiaryCount,
    documentCount,
    contactCount,
    userCount,
    childCount,
  };
}

// ── Office relations (records of other tables linked by officeId) ─────────────
// Powers the "Relaciones" tabbed section on the office detail page. Each entity
// is normalised to a {id, primary, secondary, tertiary} row so the client can
// render one generic table; column LABELS are per-entity (i18n).

export type OfficeRelationEntity = 'users' | 'contacts' | 'documents' | 'beneficiaries';

export interface OfficeRelationRow {
  id: string;
  primary: string;
  secondary: string | null;
  tertiary: string | null;
}

export interface OfficeRelationsResult {
  rows: OfficeRelationRow[];
  nextCursor: string | null;
}

const RELATION_PERMISSION: Record<OfficeRelationEntity, string> = {
  users: 'user:*',
  contacts: 'address-book:*',
  documents: 'dms:*',
  beneficiaries: 'beneficiary:*',
};

const fullName = (first?: string | null, last?: string | null): string =>
  [first, last].filter(Boolean).join(' ').trim();

export async function getOfficeRelationsService(
  ctx: RequestContext,
  id: string,
  entity: OfficeRelationEntity,
  opts: { cursor?: string; limit: number },
): Promise<OfficeRelationsResult> {
  if (!ctx.user) throw new ForbiddenError();
  // Office-scope gate (same as stats) …
  const canReadAll = await enforce(ctx.user.roles, 'office:*', 'read');
  if (!canReadAll && !ctx.user.officeIds.includes(id)) throw new ForbiddenError('office_read_denied');
  // … plus the target entity's own read permission (fail closed → the client
  // hides the tab on 403).
  if (!(await enforce(ctx.user.roles, RELATION_PERMISSION[entity], 'read'))) {
    throw new ForbiddenError('relation_read_denied');
  }

  const { cursor, limit } = opts;
  const take = limit + 1; // +1 sentinel to detect a next page
  const cursorObj = cursor ? { id: cursor } : undefined;
  const skip = cursor ? 1 : undefined;
  const page = <T extends { id: string }>(items: T[]) => {
    const hasMore = items.length > limit;
    const rows = hasMore ? items.slice(0, limit) : items;
    const last = rows[rows.length - 1];
    return { rows, nextCursor: hasMore && last ? last.id : null };
  };

  if (entity === 'beneficiaries') {
    const items = await ctx.prisma.beneficiary.findMany({
      where: { officeId: id, softDelete: false },
      orderBy: { id: 'asc' }, take, cursor: cursorObj, skip,
      select: { id: true, firstName: true, lastName: true, email: true, status: true },
    });
    const { rows, nextCursor } = page(items);
    return {
      nextCursor,
      rows: rows.map((b) => ({
        id: b.id,
        primary: fullName(b.firstName, b.lastName) || b.email || b.id,
        secondary: b.email ?? null,
        tertiary: b.status ?? null,
      })),
    };
  }

  if (entity === 'contacts') {
    const items = await ctx.prisma.address_book.findMany({
      where: { officeId: id, softDelete: false, mergedIntoId: null },
      orderBy: { id: 'asc' }, take, cursor: cursorObj, skip,
      select: { id: true, firstName: true, lastName: true, email: true, organization: true },
    });
    const { rows, nextCursor } = page(items);
    return {
      nextCursor,
      rows: rows.map((c) => ({
        id: c.id,
        primary: fullName(c.firstName, c.lastName) || c.email || c.id,
        secondary: c.email ?? null,
        tertiary: c.organization ?? null,
      })),
    };
  }

  if (entity === 'documents') {
    const items = await ctx.prisma.dms.findMany({
      where: { officeId: id, softDelete: false },
      orderBy: { id: 'asc' }, take, cursor: cursorObj, skip,
      select: { id: true, name: true, categoryCt: true, createdAt: true },
    });
    const { rows, nextCursor } = page(items);
    return {
      nextCursor,
      rows: rows.map((d) => ({
        id: d.id,
        primary: d.name,
        secondary: d.categoryCt ?? null,
        tertiary: d.createdAt ? d.createdAt.toISOString() : null,
      })),
    };
  }

  // users — via the user_office membership join (active memberships only).
  const items = await ctx.prisma.user_office.findMany({
    where: { officeId: id, softDelete: false, status: true },
    orderBy: { id: 'asc' }, take, cursor: cursorObj, skip,
    select: {
      id: true,
      user: {
        select: {
          id: true, firstName: true, lastName: true, email: true,
          roleMapping: { where: { softDelete: false }, select: { role: { select: { name: true } } }, take: 5 },
        },
      },
    },
  });
  const { rows, nextCursor } = page(items);
  return {
    nextCursor, // cursor is the user_office.id (the queried model)
    rows: rows.map((uo) => {
      const u = uo.user;
      const roles = (u?.roleMapping ?? [])
        .map((rm) => rm.role?.name)
        .filter((n): n is string => !!n);
      return {
        id: u?.id ?? uo.id,
        primary: fullName(u?.firstName, u?.lastName) || u?.email || (u?.id ?? uo.id),
        secondary: u?.email ?? null,
        tertiary: roles.length ? roles.join(', ') : null,
      };
    }),
  };
}
