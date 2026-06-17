// Internal bidirectional messaging. Personal resource: each user only ever
// sees messages where they are the sender or recipient (scoped by ctx.user.id),
// so no Casbin object is needed beyond being authenticated.
import type { RequestContext } from '../http/context';
import { ForbiddenError, NotFoundError } from '../http/errors';

function uid(ctx: RequestContext): string {
  if (!ctx.user?.id) throw new ForbiddenError('not_authenticated');
  return ctx.user.id;
}

const withParties = {
  from: { select: { id: true, firstName: true, lastName: true } },
  to: { select: { id: true, firstName: true, lastName: true } },
};

export async function listInboxService(ctx: RequestContext, box: 'inbox' | 'sent' | 'archived') {
  const me = uid(ctx);
  const where =
    box === 'sent'
      ? { fromUserId: me, softDelete: false }
      : { toUserId: me, softDelete: false, archived: box === 'archived' };
  return ctx.prisma.internal_message.findMany({ where, orderBy: { createdAt: 'desc' }, take: 200, include: withParties });
}

export async function unreadCountService(ctx: RequestContext) {
  const me = uid(ctx);
  return ctx.prisma.internal_message.count({ where: { toUserId: me, readAt: null, archived: false, softDelete: false } });
}

export async function sendMessageService(
  ctx: RequestContext,
  input: { toUserId: string; subject: string; body: string },
) {
  const me = uid(ctx);
  const recipient = await ctx.prisma.user.findFirst({ where: { id: input.toUserId }, select: { id: true } });
  if (!recipient) throw new NotFoundError('recipient_not_found');
  return ctx.prisma.internal_message.create({
    data: { fromUserId: me, toUserId: input.toUserId, subject: input.subject, body: input.body },
    include: withParties,
  });
}

async function ownedRecipientMessage(ctx: RequestContext, id: string) {
  const me = uid(ctx);
  const msg = await ctx.prisma.internal_message.findFirst({ where: { id, toUserId: me, softDelete: false } });
  if (!msg) throw new NotFoundError('message_not_found');
  return msg;
}

export async function updateMessageService(
  ctx: RequestContext,
  id: string,
  patch: { read?: boolean; favorite?: boolean; archived?: boolean },
) {
  await ownedRecipientMessage(ctx, id);
  return ctx.prisma.internal_message.update({
    where: { id },
    data: {
      ...(patch.read !== undefined ? { readAt: patch.read ? new Date() : null } : {}),
      ...(patch.favorite !== undefined ? { favorite: patch.favorite } : {}),
      ...(patch.archived !== undefined ? { archived: patch.archived } : {}),
    },
    include: withParties,
  });
}

export async function deleteMessageService(ctx: RequestContext, id: string) {
  await ownedRecipientMessage(ctx, id);
  await ctx.prisma.internal_message.update({ where: { id }, data: { softDelete: true } });
}
