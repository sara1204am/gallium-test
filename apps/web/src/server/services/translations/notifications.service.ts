/**
 * Notifications service — Phase 2.
 */
import type { TranslationNotificationType } from '@prisma/client';
import type { RequestContext } from '@/server/http/context';
import * as repo from '@/server/repositories/translations/notifications.repo';

export class NotificationsService {
  constructor(private ctx: RequestContext) {}

  async list() {
    const [rows, unread] = await Promise.all([
      repo.list(this.ctx.prisma, 20),
      repo.unreadCount(this.ctx.prisma),
    ]);
    return { items: rows, unread };
  }

  markAllRead() {
    return repo.markAllRead(this.ctx.prisma);
  }

  create(input: {
    type: TranslationNotificationType;
    message: string;
    metadata?: Record<string, unknown>;
  }) {
    return repo.create(this.ctx.prisma, {
      type: input.type,
      message: input.message,
      metadata: input.metadata as never,
    });
  }
}
