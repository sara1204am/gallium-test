// Lightweight read-only feed of the current user's alert notifications, used by
// the client-side NotificationsWatcher poller (no WebSocket — locked decision).
// Reads alert_user joined with alert directly; kept separate from alert.service
// so it stays decoupled from the admin CRUD surface.
import type { RequestContext } from '../http/context';

export interface AlertFeedItem {
  alertId: string;
  title: string;
  priority: number;
  type: number;
  createdAt: string;
  readAt: string | null;
}

export async function listMyAlertFeedService(
  ctx: RequestContext,
  userId: string,
  limit = 30,
): Promise<AlertFeedItem[]> {
  const rows = await ctx.prisma.alert_user.findMany({
    where: { userId, alert: { sent: true, softDelete: false } },
    select: {
      readAt: true,
      alert: { select: { id: true, title: true, priority: true, type: true, createdAt: true } },
    },
    orderBy: { alert: { createdAt: 'desc' } },
    take: limit,
  });
  return rows
    .filter((r): r is typeof r & { alert: NonNullable<(typeof r)['alert']> } => r.alert != null)
    .map((r) => ({
      alertId: r.alert.id,
      title: r.alert.title,
      priority: r.alert.priority,
      type: r.alert.type,
      createdAt: r.alert.createdAt.toISOString(),
      readAt: r.readAt ? r.readAt.toISOString() : null,
    }));
}
