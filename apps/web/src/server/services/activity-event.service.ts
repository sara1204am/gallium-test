import { randomUUID } from 'node:crypto';
import type { RequestContext } from '../http/context';
import { BadRequestError, ForbiddenError, NotFoundError } from '../http/errors';
import { enforce } from '../auth/acl';
import { assertBeneficiaryAccess } from './beneficiary-access';
import type { ActivityEventBatchInput, ActivityEventCreateInput } from '../http/schemas/docs-hours';

const nowEpoch = () => Math.floor(Date.now() / 1000);

async function assertActivity(ctx: RequestContext, activityId: string) {
  const a = await ctx.prisma.activity.findFirst({
    where: { id: activityId, softDelete: false, status: true },
    select: { id: true },
  });
  if (!a) throw new NotFoundError('activity_not_found_or_inactive');
}

/**
 * Validate that each specialist in `specialistIds` belongs to the beneficiary's
 * office (via user_office). The creator (ctx.user?.id) is exempt — a supervisor
 * in a parent office may log without being a direct office member.
 * Skips validation when officeId is null/undefined (unscoped beneficiary).
 */
async function assertSpecialistsInOffice(
  ctx: RequestContext,
  specialistIds: string[],
  officeId: string | null | undefined,
): Promise<void> {
  if (!officeId || specialistIds.length === 0) return;
  const creatorId = ctx.user?.id;
  // Non-creator specialists that need to be validated
  const toCheck = specialistIds.filter((id) => id !== creatorId);
  if (toCheck.length === 0) return;

  const links = await ctx.prisma.user_office.findMany({
    where: { userId: { in: toCheck }, officeId, softDelete: false },
    select: { userId: true },
  });
  const inOffice = new Set(links.map((l) => l.userId));
  const outOfOffice = toCheck.filter((id) => !inOffice.has(id));
  if (outOfOffice.length > 0) {
    throw new BadRequestError('specialist_not_in_office', { specialistIds: outOfOffice });
  }
}

function eventData(beneficiaryId: string, input: ActivityEventCreateInput, ctx: RequestContext, sessionId: string | null) {
  return {
    beneficiaryId,
    activityId: input.activityId,
    centerId: input.centerId ?? null,
    serviceId: input.serviceId ?? null,
    specialistId: input.specialistId ?? null,
    sessionId,
    hours: input.hours,
    hoursKind: input.hoursKind,
    eventDate: input.eventDate ? new Date(input.eventDate) : new Date(),
    notes: input.notes ?? null,
    deliveryMode: input.deliveryMode ?? null,
    locationDetail: input.locationDetail ?? null,
    createdBy: ctx.user?.id ?? null,
    updatedAt: nowEpoch(),
  };
}

/** Resolve the ordered unique specialist IDs from input, falling back to the context user. */
function resolveSpecialistIds(input: ActivityEventCreateInput, ctx: RequestContext): string[] {
  const raw = input.specialistIds?.length
    ? input.specialistIds
    : [input.specialistId ?? ctx.user?.id];
  return [...new Set(raw.filter((x): x is string => !!x))];
}

export async function logEventService(ctx: RequestContext, beneficiaryId: string, input: ActivityEventCreateInput) {
  await assertBeneficiaryAccess(ctx, beneficiaryId, 'write');
  await assertActivity(ctx, input.activityId);

  const unique = resolveSpecialistIds(input, ctx);

  // Validate non-creator specialists belong to the beneficiary's office.
  const bRow = await ctx.prisma.beneficiary.findUnique({
    where: { id: beneficiaryId },
    select: { officeId: true },
  });
  await assertSpecialistsInOffice(ctx, unique, bRow?.officeId);

  return ctx.prisma.$transaction(async (tx) => {
    const event = await tx.activity_event.create({
      data: {
        ...eventData(beneficiaryId, input, ctx, null),
        // Keep specialistId = creator for back-compat
        specialistId: unique[0] ?? input.specialistId ?? null,
      },
    });

    for (let i = 0; i < unique.length; i++) {
      await tx.activity_event_specialist.create({
        data: { activityEventId: event.id, userId: unique[i]!, isCreator: i === 0 },
      });
    }

    return event;
  });
}

/** Sesión grupal: un evento por beneficiario compartiendo sessionId. */
export async function logBatchService(ctx: RequestContext, input: ActivityEventBatchInput) {
  if (!ctx.user || !(await enforce(ctx.user.roles, 'beneficiary:*', 'write'))) {
    throw new ForbiddenError('beneficiary_write_denied');
  }
  await assertActivity(ctx, input.activityId);
  const sessionId = randomUUID();
  const { beneficiaryIds, ...rest } = input;

  // Verify caller can access each beneficiary before writing any events (IDOR guard).
  // assertBeneficiaryAccess throws 404/403 for out-of-scope ids — same as logEventService.
  for (const bid of beneficiaryIds) {
    await assertBeneficiaryAccess(ctx, bid, 'write');
  }

  // Resolve specialist IDs once for the whole batch (creator = ctx.user.id)
  const unique = resolveSpecialistIds(rest as ActivityEventCreateInput, ctx);

  // Validate non-creator specialists belong to each beneficiary's office.
  // Fetch all beneficiary officeIds in one query, then validate per distinct office.
  const bRows = await ctx.prisma.beneficiary.findMany({
    where: { id: { in: beneficiaryIds } },
    select: { id: true, officeId: true },
  });
  const officeIdsInBatch = [...new Set(bRows.map((b) => b.officeId).filter((id): id is string => !!id))];
  for (const oid of officeIdsInBatch) {
    await assertSpecialistsInOffice(ctx, unique, oid);
  }

  await ctx.prisma.$transaction(async (tx) => {
    for (const bid of beneficiaryIds) {
      const event = await tx.activity_event.create({
        data: {
          ...eventData(bid, rest as ActivityEventCreateInput, ctx, sessionId),
          specialistId: unique[0] ?? null,
        },
      });

      if (unique.length > 0) {
        await tx.activity_event_specialist.createMany({
          data: unique.map((userId, i) => ({
            activityEventId: event.id,
            userId,
            isCreator: i === 0,
          })),
        });
      }
    }
  });

  return { sessionId, count: beneficiaryIds.length };
}

export async function listEventsByBeneficiaryService(ctx: RequestContext, beneficiaryId: string) {
  await assertBeneficiaryAccess(ctx, beneficiaryId, 'read');
  const events = await ctx.prisma.activity_event.findMany({
    where: { beneficiaryId, softDelete: false },
    orderBy: { eventDate: 'desc' },
    take: 200,
    include: {
      activity: {
        select: { name: true, icon: true, color: true },
      },
    },
  });
  return events.map((e) => ({
    ...e,
    activityName: e.activity?.name ?? null,
    activityIcon: e.activity?.icon ?? null,
    activityColor: e.activity?.color ?? null,
  }));
}

export async function hoursSummaryService(ctx: RequestContext, beneficiaryId: string) {
  await assertBeneficiaryAccess(ctx, beneficiaryId, 'read');
  const grouped = await ctx.prisma.activity_event.groupBy({
    by: ['hoursKind'],
    where: { beneficiaryId, softDelete: false },
    _sum: { hours: true },
  });
  const summary = { direct: 0, indirect: 0, total: 0 };
  for (const g of grouped) {
    const v = Number(g._sum.hours ?? 0);
    if (g.hoursKind === 'direct') summary.direct = v;
    else if (g.hoursKind === 'indirect') summary.indirect = v;
    summary.total += v;
  }
  return summary;
}

/** Eventos de actividad filtrados por el centro de una inscripción específica. */
export async function listEventsByEnrollmentService(
  ctx: RequestContext,
  beneficiaryId: string,
  enrollmentId: string,
) {
  await assertBeneficiaryAccess(ctx, beneficiaryId, 'read');

  const enrollment = await ctx.prisma.center_enrollment.findFirst({
    where: { id: enrollmentId, beneficiaryId, softDelete: false },
    select: { centerId: true },
  });
  if (!enrollment) throw new NotFoundError('enrollment_not_found');

  return ctx.prisma.activity_event.findMany({
    where: { beneficiaryId, centerId: enrollment.centerId, softDelete: false },
    orderBy: { eventDate: 'desc' },
    take: 200,
    include: {
      activity: {
        select: { name: true, icon: true, color: true },
      },
    },
  });
}

/**
 * Returns activity events logged by (or attributed to) the calling user across ALL beneficiaries.
 *
 * Security: always scoped to ctx.user.id — the client-supplied specialistId (if any)
 * is intentionally ignored to prevent leaking another user's events.
 *
 * Authorization: requires `beneficiary:* read` — same gate used by other read services.
 *
 * Hydrates: beneficiary {id, firstName, lastName, caseCode}, center {id, name} (resolved via
 * a secondary lookup since activity_event has no Prisma relation to center),
 * activity {id, name, icon, color}, specialists list (names).
 *
 * Default limit: 200; max: 500.
 */
export async function listEventsBySpecialistService(
  ctx: RequestContext,
  opts?: { limit?: number },
): Promise<unknown[]> {
  if (!(await enforce(ctx.user?.roles ?? [], 'beneficiary:*', 'read'))) {
    throw new ForbiddenError('beneficiary_read_denied');
  }

  const callerId = ctx.user?.id;
  if (!callerId) throw new ForbiddenError('unauthenticated');
  const rawLimit = opts?.limit ?? 200;
  const take = Math.min(rawLimit, 500);

  const events = await ctx.prisma.activity_event.findMany({
    where: {
      softDelete: false,
      OR: [
        { specialists: { some: { userId: callerId } } },
        { createdBy: callerId },
      ],
    },
    orderBy: { eventDate: 'desc' },
    take,
    include: {
      beneficiary: { select: { id: true, firstName: true, lastName: true, caseCode: true } },
      activity: { select: { id: true, name: true, icon: true, color: true } },
      specialists: {
        select: {
          userId: true,
          isCreator: true,
          user: { select: { firstName: true, lastName: true } },
        },
      },
    },
  });

  // Resolve center names for unique centerIds (activity_event has no Prisma relation to center)
  const centerIds = [...new Set(events.map((e) => e.centerId).filter((id): id is string => !!id))];
  const centers =
    centerIds.length > 0
      ? await ctx.prisma.center.findMany({
          where: { id: { in: centerIds } },
          select: { id: true, name: true },
        })
      : [];
  const centerMap = new Map(centers.map((c) => [c.id, c]));

  return events.map((e) => ({
    ...e,
    center: e.centerId ? (centerMap.get(e.centerId) ?? null) : null,
  }));
}

/** Eventos potencialmente duplicados: misma actividad ±30min y ±0.25h. */
export async function findSimilarService(
  ctx: RequestContext,
  beneficiaryId: string,
  activityId: string,
  eventDate: Date,
  hours: number,
) {
  await assertBeneficiaryAccess(ctx, beneficiaryId, 'read');
  const from = new Date(eventDate.getTime() - 30 * 60 * 1000);
  const to = new Date(eventDate.getTime() + 30 * 60 * 1000);
  const candidates = await ctx.prisma.activity_event.findMany({
    where: { beneficiaryId, activityId, softDelete: false, eventDate: { gte: from, lte: to } },
  });
  return candidates.filter((c) => Math.abs(Number(c.hours) - hours) <= 0.25);
}
