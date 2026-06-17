import type { RequestContext } from '../http/context';
import { ConflictError, ForbiddenError, NotFoundError } from '../http/errors';
import { enforce } from '../auth/acl';
import * as repo from '../repositories/org-link.repository';
import type { LinkDef } from '../repositories/org-link.repository';

const CENTER_SERVICE: LinkDef = { delegate: 'center_service', parentKey: 'centerId', childKey: 'serviceId' };
const SERVICE_ACTIVITY: LinkDef = { delegate: 'service_activity', parentKey: 'serviceId', childKey: 'activityId' };
const OFFICE_CENTER: LinkDef = { delegate: 'office_center', parentKey: 'centerId', childKey: 'officeId' };

async function requireWrite(ctx: RequestContext, resource: string): Promise<void> {
  if (!ctx.user) throw new ForbiddenError();
  if (await enforce(ctx.user.roles, resource, 'write')) return;
  throw new ForbiddenError('org_link_write_denied');
}
async function requireRead(ctx: RequestContext, resource: string): Promise<void> {
  if (!ctx.user) throw new ForbiddenError();
  if (await enforce(ctx.user.roles, resource, 'read')) return;
  throw new ForbiddenError('org_link_read_denied');
}

async function attach(ctx: RequestContext, def: LinkDef, resource: string, parentId: string, childId: string) {
  await requireWrite(ctx, resource);
  const existing = await repo.findExisting(ctx.prisma, def, parentId, childId);
  if (existing) {
    if (!existing.softDelete && existing.status) throw new ConflictError('link_already_exists');
    return repo.reactivate(ctx.prisma, def, existing.id);
  }
  const sortOrder = await repo.nextSortOrder(ctx.prisma, def, parentId);
  return repo.createLink(ctx.prisma, def, parentId, childId, sortOrder);
}

// ── center ↔ service ──────────────────────────────────────────────────────────
export const attachCenterServiceService = (ctx: RequestContext, centerId: string, serviceId: string) =>
  attach(ctx, CENTER_SERVICE, 'center:*', centerId, serviceId);
export const listCenterServicesService = async (ctx: RequestContext, centerId: string) => {
  await requireRead(ctx, 'center:*');
  return repo.findByParent(ctx.prisma, CENTER_SERVICE, centerId);
};
export const toggleCenterServiceService = async (ctx: RequestContext, linkId: string, enabled: boolean) => {
  await requireWrite(ctx, 'center:*');
  return repo.toggle(ctx.prisma, CENTER_SERVICE, linkId, enabled);
};
export const reorderCenterServicesService = async (
  ctx: RequestContext,
  items: Array<{ id: string; sortOrder: number }>,
) => {
  await requireWrite(ctx, 'center:*');
  return repo.reorder(ctx.prisma, CENTER_SERVICE, items);
};

// ── service ↔ activity ────────────────────────────────────────────────────────
export const attachServiceActivityService = (ctx: RequestContext, serviceId: string, activityId: string) =>
  attach(ctx, SERVICE_ACTIVITY, 'service:*', serviceId, activityId);
export const listServiceActivitiesService = async (ctx: RequestContext, serviceId: string) => {
  await requireRead(ctx, 'service:*');
  return repo.findByParent(ctx.prisma, SERVICE_ACTIVITY, serviceId);
};
export const toggleServiceActivityService = async (ctx: RequestContext, linkId: string, enabled: boolean) => {
  await requireWrite(ctx, 'service:*');
  return repo.toggle(ctx.prisma, SERVICE_ACTIVITY, linkId, enabled);
};
export const reorderServiceActivitiesService = async (
  ctx: RequestContext,
  items: Array<{ id: string; sortOrder: number }>,
) => {
  await requireWrite(ctx, 'service:*');
  return repo.reorder(ctx.prisma, SERVICE_ACTIVITY, items);
};

// ── office ↔ center ───────────────────────────────────────────────────────────
// Adaptación: la regla legacy "solo oficinas leaf (typeId='1')" era específica de FOC.
// En gallium cualquier oficina activa puede alojar un centro; solo validamos existencia.
export const attachOfficeCenterService = async (ctx: RequestContext, centerId: string, officeId: string) => {
  await requireWrite(ctx, 'center:*');
  const office = await ctx.prisma.office.findFirst({
    where: { id: officeId, softDelete: false },
    select: { id: true },
  });
  if (!office) throw new NotFoundError('office_not_found');
  return attach(ctx, OFFICE_CENTER, 'center:*', centerId, officeId);
};
export const listOfficeCentersService = async (ctx: RequestContext, centerId: string) => {
  await requireRead(ctx, 'center:*');
  return repo.findByParent(ctx.prisma, OFFICE_CENTER, centerId);
};
export const toggleOfficeCenterService = async (ctx: RequestContext, linkId: string, enabled: boolean) => {
  await requireWrite(ctx, 'center:*');
  return repo.toggle(ctx.prisma, OFFICE_CENTER, linkId, enabled);
};
export const reorderOfficeCentersService = async (
  ctx: RequestContext,
  items: Array<{ id: string; sortOrder: number }>,
) => {
  await requireWrite(ctx, 'center:*');
  return repo.reorder(ctx.prisma, OFFICE_CENTER, items);
};
