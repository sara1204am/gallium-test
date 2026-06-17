import type { RequestContext } from '../http/context';
import { ForbiddenError } from '../http/errors';
import { enforce } from '../auth/acl';

interface LabeledEntity {
  name: string;
  nameTranslations?: Record<string, string> | null;
  code: string;
}

function labelOf(entity: LabeledEntity, uiLang: string): string {
  const tr = (entity.nameTranslations ?? {}) as Record<string, string>;
  return tr[uiLang] ?? tr['en'] ?? entity.name ?? entity.code ?? '';
}

export interface ActivityByCenterRow {
  activityId: string;
  activityCode: string;
  activityLabel: string;
  activityIcon: string | null;
  activityColor: string | null;
  serviceId: string;
  serviceCode: string;
  serviceLabel: string;
  sortOrder: number;
}

export async function activitiesByCenterService(
  ctx: RequestContext,
  centerId: string,
  uiLang: string,
): Promise<ActivityByCenterRow[]> {
  if (!ctx.user || !(await enforce(ctx.user.roles, 'center:*', 'read'))) throw new ForbiddenError();

  const cs = await ctx.prisma.center_service.findMany({
    where: { centerId, softDelete: false, status: true },
    orderBy: { sortOrder: 'asc' },
  });
  const serviceIds = cs.map((r) => r.serviceId);
  if (serviceIds.length === 0) return [];

  const sa = await ctx.prisma.service_activity.findMany({
    where: { serviceId: { in: serviceIds }, softDelete: false, status: true },
    orderBy: { sortOrder: 'asc' },
  });
  const activityIds = sa.map((r) => r.activityId);
  if (activityIds.length === 0) return [];

  const [activities, services] = await Promise.all([
    ctx.prisma.activity.findMany({ where: { id: { in: activityIds }, softDelete: false, status: true } }),
    ctx.prisma.service.findMany({ where: { id: { in: serviceIds }, softDelete: false, status: true } }),
  ]);
  const activityById = new Map(activities.map((a) => [a.id, a]));
  const serviceById = new Map(services.map((s) => [s.id, s]));

  const seen = new Set<string>();
  const out: ActivityByCenterRow[] = [];
  for (const link of sa) {
    if (seen.has(link.activityId)) continue;
    const a = activityById.get(link.activityId);
    const s = serviceById.get(link.serviceId);
    if (!a || !s) continue;
    seen.add(link.activityId);
    out.push({
      activityId: a.id,
      activityCode: a.code,
      activityLabel: labelOf(a as LabeledEntity, uiLang),
      activityIcon: a.icon ?? null,
      activityColor: a.color ?? null,
      serviceId: s.id,
      serviceCode: s.code,
      serviceLabel: labelOf(s as LabeledEntity, uiLang),
      sortOrder: link.sortOrder ?? 0,
    });
  }
  out.sort((x, y) => x.sortOrder - y.sortOrder);
  return out;
}
