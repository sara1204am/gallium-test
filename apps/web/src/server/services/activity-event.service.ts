import { randomUUID } from 'node:crypto';
import type { RequestContext } from '../http/context';
import { ForbiddenError, NotFoundError } from '../http/errors';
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

  // Resolve specialist IDs once for the whole batch (creator = ctx.user.id)
  const unique = resolveSpecialistIds(rest as ActivityEventCreateInput, ctx);

  await ctx.prisma.$transaction(async (tx) => {
    for (const bid of beneficiaryIds) {
      const event = await tx.activity_event.create({
        data: {
          ...eventData(bid, rest as ActivityEventCreateInput, ctx, sessionId),
          specialistId: unique[0] ?? null,
        },
      });

      for (let i = 0; i < unique.length; i++) {
        await tx.activity_event_specialist.create({
          data: { activityEventId: event.id, userId: unique[i]!, isCreator: i === 0 },
        });
      }
    }
  });

  return { sessionId, count: beneficiaryIds.length };
}

export async function listEventsByBeneficiaryService(ctx: RequestContext, beneficiaryId: string) {
  await assertBeneficiaryAccess(ctx, beneficiaryId, 'read');
  return ctx.prisma.activity_event.findMany({
    where: { beneficiaryId, softDelete: false },
    orderBy: { eventDate: 'desc' },
    take: 200,
  });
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
