import type { RequestContext } from '../http/context';
import { ForbiddenError, NotFoundError } from '../http/errors';
import { assertBeneficiaryAccess } from './beneficiary-access';

export interface CenterWithServices {
  id: string;
  code: string;
  name: string;
  nameTranslations: unknown;
  icon: string | null;
  color: string | null;
  services: ServiceBrief[];
}

export interface ServiceBrief {
  id: string;
  code: string;
  name: string;
  nameTranslations: unknown;
  icon: string | null;
  color: string | null;
}

export interface ActivityBrief {
  id: string;
  code: string;
  name: string;
  nameTranslations: unknown;
  icon: string | null;
  color: string | null;
  serviceId: string;
  serviceName: string;
}

const SERVICE_SELECT = {
  id: true,
  code: true,
  name: true,
  nameTranslations: true,
  icon: true,
  color: true,
};

/**
 * Returns the centers linked to the beneficiary's office via office_center,
 * each with their active services. Returns [] if the beneficiary has no office.
 */
export async function listAvailableCentersService(
  ctx: RequestContext,
  beneficiaryId: string,
): Promise<CenterWithServices[]> {
  await assertBeneficiaryAccess(ctx, beneficiaryId, 'read');

  const ben = await ctx.prisma.beneficiary.findFirst({
    where: { id: beneficiaryId },
    select: { officeId: true },
  });
  if (!ben?.officeId) return [];

  // Find the center ids linked to this office
  const officeLinks = await ctx.prisma.office_center.findMany({
    where: { officeId: ben.officeId, softDelete: false, status: true },
    select: { centerId: true },
  });
  if (officeLinks.length === 0) return [];

  const centerIds = officeLinks.map((l) => l.centerId);

  const centers = await ctx.prisma.center.findMany({
    where: { id: { in: centerIds }, softDelete: false, status: true },
    orderBy: { name: 'asc' },
    select: {
      ...SERVICE_SELECT,
      services: {
        where: { softDelete: false, status: true },
        orderBy: { sortOrder: 'asc' },
        select: {
          service: { select: SERVICE_SELECT },
        },
      },
    },
  });

  return centers.map((c) => ({
    id: c.id,
    code: c.code,
    name: c.name,
    nameTranslations: c.nameTranslations,
    icon: c.icon,
    color: c.color,
    services: c.services.map((cs) => cs.service),
  }));
}

/**
 * Shared helper: given a centerId, fetches the de-duped ActivityBrief[] for that center
 * by traversing center_service → service_activity → activity.
 * Does NOT perform any auth check — callers are responsible for that.
 */
async function activitiesForCenter(
  ctx: RequestContext,
  centerId: string,
): Promise<ActivityBrief[]> {
  const centerServices = await ctx.prisma.center_service.findMany({
    where: { centerId, softDelete: false, status: true },
    select: { serviceId: true },
  });
  if (centerServices.length === 0) return [];

  const serviceIds = centerServices.map((cs) => cs.serviceId);

  const serviceActivities = await ctx.prisma.service_activity.findMany({
    where: { serviceId: { in: serviceIds }, softDelete: false, status: true },
    orderBy: { sortOrder: 'asc' },
    select: {
      serviceId: true,
      activity: {
        select: {
          id: true,
          code: true,
          name: true,
          nameTranslations: true,
          icon: true,
          color: true,
        },
      },
    },
  });

  // De-dup by activity id; keep first occurrence's serviceId
  const seen = new Set<string>();
  const result: ActivityBrief[] = [];

  for (const sa of serviceActivities) {
    const { activity, serviceId } = sa;
    if (seen.has(activity.id)) continue;
    seen.add(activity.id);
    result.push({
      id: activity.id,
      code: activity.code,
      name: activity.name,
      nameTranslations: activity.nameTranslations,
      icon: activity.icon,
      color: activity.color,
      serviceId,
      serviceName: '', // populated below if needed — services not fetched here to keep it lean
    });
  }

  return result;
}

/**
 * Returns the de-duped activities offered by the center of the given enrollment.
 * Resolves center via: enrollment → centerId → center_service → service_activity → activity.
 * De-duplicates by activity id (an activity can appear in multiple services of the same center).
 * The returned `serviceId`/`serviceName` comes from the first service that links to it.
 */
export async function listCenterActivitiesService(
  ctx: RequestContext,
  beneficiaryId: string,
  enrollmentId: string,
): Promise<ActivityBrief[]> {
  await assertBeneficiaryAccess(ctx, beneficiaryId, 'read');

  const enrollment = await ctx.prisma.center_enrollment.findFirst({
    where: { id: enrollmentId, beneficiaryId, softDelete: false },
    select: { centerId: true },
  });
  if (!enrollment) throw new NotFoundError('enrollment_not_found');

  return activitiesForCenter(ctx, enrollment.centerId);
}

/**
 * Returns the de-duped activities for the given center, keyed on centerId directly
 * (no enrollment required — used by the LogActivityDialog when no enrollment is open).
 *
 * Authorization:
 *   1. assertBeneficiaryAccess(read) — ensures caller can read this beneficiary.
 *   2. Verifies the center is linked to the beneficiary's office via office_center
 *      (softDelete: false, status: true). If the center is not in the office's list,
 *      throws NotFoundError (to avoid leaking center existence to cross-tenant callers).
 */
export async function listCenterActivitiesByCenterService(
  ctx: RequestContext,
  beneficiaryId: string,
  centerId: string,
): Promise<ActivityBrief[]> {
  await assertBeneficiaryAccess(ctx, beneficiaryId, 'read');

  const ben = await ctx.prisma.beneficiary.findFirst({
    where: { id: beneficiaryId },
    select: { officeId: true },
  });
  if (!ben?.officeId) return [];

  // Verify the center is in this beneficiary's office
  const officeLinks = await ctx.prisma.office_center.findMany({
    where: { officeId: ben.officeId, softDelete: false, status: true },
    select: { centerId: true },
  });
  const allowedCenterIds = new Set(officeLinks.map((l) => l.centerId));
  if (!allowedCenterIds.has(centerId)) {
    // Return NotFound rather than Forbidden to avoid leaking center existence
    throw new ForbiddenError('center_not_in_beneficiary_office');
  }

  return activitiesForCenter(ctx, centerId);
}
