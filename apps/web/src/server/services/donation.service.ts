import type { RequestContext } from '../http/context';
import { NotFoundError } from '../http/errors';
import { assertBeneficiaryAccess } from './beneficiary-access';
import type { DonationCreateInput } from '../http/schemas/donation';

const nowEpoch = () => Math.floor(Date.now() / 1000);

export async function listDonationsService(ctx: RequestContext, beneficiaryId: string) {
  await assertBeneficiaryAccess(ctx, beneficiaryId, 'read');
  return ctx.prisma.donation.findMany({
    where: { beneficiaryId, softDelete: false },
    orderBy: { donatedAt: 'desc' },
    include: { lines: { include: { item: { select: { id: true, name: true, unitCt: true } } } } },
  });
}

export async function createDonationService(ctx: RequestContext, beneficiaryId: string, input: DonationCreateInput) {
  await assertBeneficiaryAccess(ctx, beneficiaryId, 'write');

  // Validate all referenced items exist + active.
  const itemIds = [...new Set(input.lines.map((l) => l.donationItemId))];
  const found = await ctx.prisma.donation_item.findMany({
    where: { id: { in: itemIds }, softDelete: false, status: true },
    select: { id: true },
  });
  if (found.length !== itemIds.length) throw new NotFoundError('donation_item_not_found_or_inactive');

  return ctx.prisma.donation.create({
    data: {
      beneficiaryId,
      donatedAt: input.donatedAt ? new Date(input.donatedAt) : new Date(),
      notes: input.notes ?? null,
      createdBy: ctx.user?.id ?? null,
      updatedAt: nowEpoch(),
      lines: { create: input.lines.map((l) => ({ donationItemId: l.donationItemId, quantity: l.quantity })) },
    },
    include: { lines: { include: { item: { select: { id: true, name: true } } } } },
  });
}

export async function deleteDonationService(ctx: RequestContext, beneficiaryId: string, donationId: string) {
  await assertBeneficiaryAccess(ctx, beneficiaryId, 'write');
  const d = await ctx.prisma.donation.findFirst({ where: { id: donationId, softDelete: false }, select: { id: true, beneficiaryId: true } });
  if (!d || d.beneficiaryId !== beneficiaryId) throw new NotFoundError('donation_not_found');
  await ctx.prisma.donation.update({ where: { id: donationId }, data: { softDelete: true, updatedAt: nowEpoch() } });
}
