import type { RequestContext } from '../http/context';
import { ConflictError, ForbiddenError, NotFoundError } from '../http/errors';
import { enforce } from '../auth/acl';
import type { DonationItemCreateInput, DonationItemUpdateInput } from '../http/schemas/donation';

const nowEpoch = () => Math.floor(Date.now() / 1000);

async function requireWrite(ctx: RequestContext) {
  if (!ctx.user || !(await enforce(ctx.user.roles, 'donation:*', 'write'))) throw new ForbiddenError('donation_write_denied');
}
async function requireRead(ctx: RequestContext) {
  if (!ctx.user || !(await enforce(ctx.user.roles, 'donation:*', 'read'))) throw new ForbiddenError('donation_read_denied');
}

export async function listDonationItemsService(ctx: RequestContext, params: { cursor?: string; limit: number; search?: string }) {
  await requireRead(ctx);
  const where = {
    softDelete: false,
    ...(params.search ? { OR: [{ code: { contains: params.search } }, { name: { contains: params.search } }] } : {}),
  };
  const [rows, total] = await Promise.all([
    ctx.prisma.donation_item.findMany({
      where,
      orderBy: { name: 'asc' },
      take: params.limit + 1,
      ...(params.cursor ? { cursor: { id: params.cursor }, skip: 1 } : {}),
    }),
    ctx.prisma.donation_item.count({ where }),
  ]);
  let nextCursor: string | undefined;
  if (rows.length > params.limit) nextCursor = rows.pop()!.id;
  return { rows, nextCursor, total };
}

export async function getDonationItemService(ctx: RequestContext, id: string) {
  await requireRead(ctx);
  const row = await ctx.prisma.donation_item.findFirst({ where: { id, softDelete: false } });
  if (!row) throw new NotFoundError('donation_item_not_found');
  return row;
}

export async function createDonationItemService(ctx: RequestContext, input: DonationItemCreateInput) {
  await requireWrite(ctx);
  const exists = await ctx.prisma.donation_item.findUnique({ where: { code: input.code }, select: { id: true } });
  if (exists) throw new ConflictError('code_taken');
  return ctx.prisma.donation_item.create({ data: { ...input, updatedAt: nowEpoch() } as never });
}

export async function updateDonationItemService(ctx: RequestContext, id: string, input: DonationItemUpdateInput) {
  await requireWrite(ctx);
  const existing = await ctx.prisma.donation_item.findFirst({ where: { id, softDelete: false }, select: { id: true } });
  if (!existing) throw new NotFoundError('donation_item_not_found');
  return ctx.prisma.donation_item.update({ where: { id }, data: { ...input, updatedAt: nowEpoch() } as never });
}

export async function deleteDonationItemService(ctx: RequestContext, id: string) {
  await requireWrite(ctx);
  const existing = await ctx.prisma.donation_item.findFirst({ where: { id, softDelete: false }, select: { id: true } });
  if (!existing) throw new NotFoundError('donation_item_not_found');
  await ctx.prisma.donation_item.update({ where: { id }, data: { softDelete: true, status: false, updatedAt: nowEpoch() } });
}
