import type { RequestContext } from '../http/context';
import { ConflictError, ForbiddenError } from '../http/errors';
import { enforce } from '../auth/acl';
import { assertBeneficiaryAccess } from './beneficiary-access';

const nowEpoch = () => Math.floor(Date.now() / 1000);
type Parent = 'center' | 'service';

function resourceFor(parent: Parent): string {
  return parent === 'center' ? 'center:*' : 'service:*';
}
// AI: any allowed because the Prisma delegate name (center_required_doc /
// service_required_doc) is resolved dynamically across two identical tables.
function delegate(ctx: RequestContext, parent: Parent): any {
  return (ctx.prisma as unknown as Record<string, unknown>)[`${parent}_required_doc`];
}
function parentKey(parent: Parent): 'centerId' | 'serviceId' {
  return parent === 'center' ? 'centerId' : 'serviceId';
}

async function requireWrite(ctx: RequestContext, parent: Parent) {
  if (!ctx.user || !(await enforce(ctx.user.roles, resourceFor(parent), 'write')))
    throw new ForbiddenError('required_doc_write_denied');
}
async function requireRead(ctx: RequestContext, parent: Parent) {
  if (!ctx.user || !(await enforce(ctx.user.roles, resourceFor(parent), 'read')))
    throw new ForbiddenError('required_doc_read_denied');
}

export async function listRequiredDocsService(ctx: RequestContext, parent: Parent, parentId: string) {
  await requireRead(ctx, parent);
  return delegate(ctx, parent).findMany({
    where: { [parentKey(parent)]: parentId, softDelete: false },
    orderBy: { sortOrder: 'asc' },
    include: { docDef: { select: { id: true, name: true } } },
  });
}

export async function attachRequiredDocService(ctx: RequestContext, parent: Parent, parentId: string, dmsDefId: string) {
  await requireWrite(ctx, parent);
  const key = parentKey(parent);
  const existing = await delegate(ctx, parent).findFirst({ where: { [key]: parentId, dmsDefId } });
  if (existing) {
    if (!existing.softDelete && existing.status) throw new ConflictError('required_doc_already_exists');
    return delegate(ctx, parent).update({
      where: { id: existing.id },
      data: { softDelete: false, status: true, updatedAt: nowEpoch() },
    });
  }
  const agg = await delegate(ctx, parent).aggregate({ where: { [key]: parentId }, _max: { sortOrder: true } });
  const sortOrder = (agg._max?.sortOrder ?? -1) + 1;
  return delegate(ctx, parent).create({
    data: { [key]: parentId, dmsDefId, sortOrder, status: true, softDelete: false, updatedAt: nowEpoch() },
  });
}

export async function toggleRequiredDocService(ctx: RequestContext, parent: Parent, linkId: string, enabled: boolean) {
  await requireWrite(ctx, parent);
  return delegate(ctx, parent).update({
    where: { id: linkId },
    data: { softDelete: !enabled, status: enabled, updatedAt: nowEpoch() },
  });
}

export async function reorderRequiredDocsService(
  ctx: RequestContext,
  parent: Parent,
  items: Array<{ id: string; sortOrder: number }>,
) {
  await requireWrite(ctx, parent);
  const d = delegate(ctx, parent);
  return ctx.prisma.$transaction(
    items.map((it) => d.update({ where: { id: it.id }, data: { sortOrder: it.sortOrder, updatedAt: nowEpoch() } })),
  );
}

// ── Docs requeridos por beneficiario (unión sobre inscripciones abiertas) ─────
export interface RequiredDocStatus {
  dmsDefId: string;
  name: string;
  uploaded: boolean;
  sources: string[]; // center ids / service ids that require it
}

export async function requiredDocsByBeneficiaryService(
  ctx: RequestContext,
  beneficiaryId: string,
): Promise<RequiredDocStatus[]> {
  await assertBeneficiaryAccess(ctx, beneficiaryId, 'read');

  const enrollments = await ctx.prisma.center_enrollment.findMany({
    where: { beneficiaryId, status: 'open', softDelete: false },
    select: { centerId: true },
  });
  const centerIds = [...new Set(enrollments.map((e) => e.centerId))];
  if (centerIds.length === 0) return [];

  const centerServices = await ctx.prisma.center_service.findMany({
    where: { centerId: { in: centerIds }, softDelete: false, status: true },
    select: { serviceId: true },
  });
  const serviceIds = [...new Set(centerServices.map((s) => s.serviceId))];

  const [centerReq, serviceReq] = await Promise.all([
    ctx.prisma.center_required_doc.findMany({
      where: { centerId: { in: centerIds }, softDelete: false, status: true },
      include: { docDef: { select: { id: true, name: true } } },
    }),
    serviceIds.length
      ? ctx.prisma.service_required_doc.findMany({
          where: { serviceId: { in: serviceIds }, softDelete: false, status: true },
          include: { docDef: { select: { id: true, name: true } } },
        })
      : Promise.resolve([]),
  ]);

  const byDef = new Map<string, RequiredDocStatus>();
  for (const r of centerReq) {
    const cur = byDef.get(r.dmsDefId) ?? { dmsDefId: r.dmsDefId, name: r.docDef.name, uploaded: false, sources: [] };
    cur.sources.push(`center:${r.centerId}`);
    byDef.set(r.dmsDefId, cur);
  }
  for (const r of serviceReq) {
    const cur = byDef.get(r.dmsDefId) ?? { dmsDefId: r.dmsDefId, name: r.docDef.name, uploaded: false, sources: [] };
    cur.sources.push(`service:${r.serviceId}`);
    byDef.set(r.dmsDefId, cur);
  }
  const defIds = [...byDef.keys()];
  if (defIds.length === 0) return [];

  const uploads = await ctx.prisma.dms.findMany({
    where: { model: 'beneficiary', modelId: beneficiaryId, dmsDefId: { in: defIds }, softDelete: false },
    select: { dmsDefId: true },
  });
  for (const u of uploads) {
    if (u.dmsDefId && byDef.has(u.dmsDefId)) byDef.get(u.dmsDefId)!.uploaded = true;
  }
  return [...byDef.values()];
}

export async function countMissingRequiredDocs(ctx: RequestContext, beneficiaryId: string): Promise<number> {
  const list = await requiredDocsByBeneficiaryService(ctx, beneficiaryId);
  return list.filter((d) => !d.uploaded).length;
}
