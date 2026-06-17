import type { RequestContext } from '../http/context';
import { NotFoundError } from '../http/errors';
import { assertBeneficiaryAccess } from './beneficiary-access';
import * as repo from '../repositories/engagement.repository';
import type { EngagementCreateInput } from '../http/schemas/case';

export type { EngagementRow } from '../repositories/engagement.repository';

async function assertEngagementInBeneficiary(ctx: RequestContext, beneficiaryId: string, engagementId: string) {
  const e = await repo.findById(ctx.prisma, engagementId);
  if (!e || e.beneficiaryId !== beneficiaryId) throw new NotFoundError('engagement_not_found');
  return e;
}

export async function listEngagementsService(ctx: RequestContext, beneficiaryId: string) {
  await assertBeneficiaryAccess(ctx, beneficiaryId, 'read');
  return repo.listByBeneficiary(ctx.prisma, beneficiaryId);
}

export async function subscribeEngagementService(
  ctx: RequestContext,
  beneficiaryId: string,
  input: EngagementCreateInput,
) {
  await assertBeneficiaryAccess(ctx, beneficiaryId, 'write');
  const pathway = await ctx.prisma.pathway.findFirst({
    where: { id: input.pathwayId, softDelete: false, status: true },
    select: { id: true },
  });
  if (!pathway) throw new NotFoundError('pathway_not_found_or_inactive');

  // Idempotente: si ya hay una suscripción abierta, devolverla.
  const open = await repo.findOpen(ctx.prisma, beneficiaryId, input.pathwayId);
  if (open) return open;

  return repo.create(ctx.prisma, {
    beneficiaryId,
    pathwayId: input.pathwayId,
    engagementStatus: 'open',
    subscribedBy: ctx.user?.id ?? null,
    notes: input.notes ?? null,
  });
}

export async function closeEngagementService(
  ctx: RequestContext,
  beneficiaryId: string,
  engagementId: string,
  notes?: string | null,
) {
  await assertBeneficiaryAccess(ctx, beneficiaryId, 'write');
  const e = await assertEngagementInBeneficiary(ctx, beneficiaryId, engagementId);
  if (e.engagementStatus === 'closed') return e;
  return repo.update(ctx.prisma, engagementId, {
    engagementStatus: 'closed',
    closedAt: new Date(),
    closedBy: ctx.user?.id ?? null,
    ...(notes != null ? { notes } : {}),
  });
}
