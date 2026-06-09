// Portal dashboard summary service — server-side only.
// Fetches all stat counts and lists in parallel to minimise latency.
// Every query is scoped by `beneficiaryId` so a portal session can never
// see another beneficiary's data.
import type { RequestContext } from '../http/context';

export interface DashboardEventDto {
  id: string;
  title: string;
  startsAt: string;
  type: string;
}

export interface DashboardDmsItem {
  id: string;
  name: string;
  fileName: string;
  createdAt: string;
}

export interface DashboardSummaryDto {
  pendingForms: number;
  unreadNotifications: number;
  upcomingEvents: DashboardEventDto[];
  recentDocuments: DashboardDmsItem[];
}

export async function getDashboardSummary(
  ctx: RequestContext,
  beneficiaryId: string,
): Promise<DashboardSummaryDto> {
  const now = new Date();
  const in7Days = new Date(now.getTime() + 7 * 24 * 60 * 60 * 1000);

  const [pendingForms, unreadNotifications, upcomingEvents, recentDocuments] =
    await Promise.all([
      // Pending form assignments
      ctx.prisma.beneficiary_form_assignment.count({
        where: {
          beneficiaryId,
          status: 'pending',
        },
      }),

      // Unread notifications (readAt is null)
      ctx.prisma.portal_notification.count({
        where: {
          beneficiaryId,
          readAt: null,
        },
      }),

      // Upcoming calendar events in the next 7 days, up to 3
      ctx.prisma.portal_calendar_event.findMany({
        where: {
          beneficiaryId,
          softDelete: false,
          startsAt: { gte: now, lte: in7Days },
        },
        select: {
          id: true,
          title: true,
          startsAt: true,
          type: true,
        },
        orderBy: { startsAt: 'asc' },
        take: 3,
      }),

      // Most recent 3 DMS documents for this beneficiary
      ctx.prisma.dms.findMany({
        where: {
          softDelete: false,
          model: 'beneficiary',
          modelId: beneficiaryId,
          scanStatus: { not: 'PENDING' },
        },
        select: {
          id: true,
          name: true,
          fileName: true,
          createdAt: true,
        },
        orderBy: { createdAt: 'desc' },
        take: 3,
      }),
    ]);

  return {
    pendingForms,
    unreadNotifications,
    upcomingEvents: upcomingEvents.map((e) => ({
      id: e.id,
      title: e.title,
      startsAt: e.startsAt.toISOString(),
      type: e.type,
    })),
    recentDocuments: recentDocuments.map((d) => ({
      id: d.id,
      name: d.name,
      fileName: d.fileName,
      createdAt: d.createdAt?.toISOString() ?? new Date(0).toISOString(),
    })),
  };
}
