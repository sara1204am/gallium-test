import type { RequestContext } from '../http/context';
import { BadRequestError, NotFoundError } from '../http/errors';
import { assertBeneficiaryAccess } from './beneficiary-access';
import * as repo from '../repositories/center-enrollment.repository';
import type { EnrollmentCreateInput, EnrollmentUpdateInput } from '../http/schemas/case';

export type { EnrollmentRow } from '../repositories/center-enrollment.repository';

async function assertEnrollmentInBeneficiary(ctx: RequestContext, beneficiaryId: string, enrollmentId: string) {
  const e = await repo.findById(ctx.prisma, enrollmentId);
  if (!e || e.beneficiaryId !== beneficiaryId) throw new NotFoundError('enrollment_not_found');
  return e;
}

export async function listEnrollmentsService(ctx: RequestContext, beneficiaryId: string) {
  await assertBeneficiaryAccess(ctx, beneficiaryId, 'read');
  return repo.listByBeneficiary(ctx.prisma, beneficiaryId);
}

export async function enrollService(ctx: RequestContext, beneficiaryId: string, input: EnrollmentCreateInput) {
  await assertBeneficiaryAccess(ctx, beneficiaryId, 'write');

  const center = await ctx.prisma.center.findFirst({
    where: { id: input.centerId, softDelete: false, status: true },
    select: { id: true },
  });
  if (!center) throw new NotFoundError('center_not_found_or_inactive');

  // El centro debe estar vinculado a la oficina del beneficiario (si la tiene).
  const ben = await ctx.prisma.beneficiary.findFirst({
    where: { id: beneficiaryId },
    select: { officeId: true },
  });
  if (ben?.officeId) {
    const link = await ctx.prisma.office_center.findFirst({
      where: { centerId: input.centerId, officeId: ben.officeId, softDelete: false, status: true },
      select: { id: true },
    });
    if (!link) throw new BadRequestError('center_not_in_beneficiary_office');
  }

  // Idempotente: si ya hay una inscripción abierta en el centro, devolverla.
  const open = await repo.findOpen(ctx.prisma, beneficiaryId, input.centerId);
  if (open) return open;

  return repo.create(ctx.prisma, {
    beneficiaryId,
    centerId: input.centerId,
    status: 'open',
    enrolledBy: ctx.user?.id ?? null,
    enrollmentReasonCode: input.enrollmentReasonCode ?? null,
    recommendedBy: input.recommendedBy ?? null,
    notes: input.notes ?? null,
  });
}

export async function closeEnrollmentService(
  ctx: RequestContext,
  beneficiaryId: string,
  enrollmentId: string,
  reason?: string | null,
  closureReasonCode?: string | null,
) {
  await assertBeneficiaryAccess(ctx, beneficiaryId, 'write');
  const e = await assertEnrollmentInBeneficiary(ctx, beneficiaryId, enrollmentId);
  if (e.status === 'closed') return e;
  return repo.update(ctx.prisma, enrollmentId, {
    status: 'closed',
    closedAt: new Date(),
    closedBy: ctx.user?.id ?? null,
    closeReason: reason ?? null,
    closureReasonCode: closureReasonCode ?? null,
  });
}

export async function reenrollService(ctx: RequestContext, beneficiaryId: string, enrollmentId: string) {
  await assertBeneficiaryAccess(ctx, beneficiaryId, 'write');
  const e = await assertEnrollmentInBeneficiary(ctx, beneficiaryId, enrollmentId);
  if (e.status === 'open') return e;
  return repo.update(ctx.prisma, enrollmentId, { status: 'open', closedAt: null, closedBy: null, closeReason: null });
}

export async function updateEnrollmentMetadataService(
  ctx: RequestContext,
  beneficiaryId: string,
  enrollmentId: string,
  input: EnrollmentUpdateInput,
) {
  await assertBeneficiaryAccess(ctx, beneficiaryId, 'write');
  await assertEnrollmentInBeneficiary(ctx, beneficiaryId, enrollmentId);
  return repo.update(ctx.prisma, enrollmentId, {
    recommendedBy: input.recommendedBy ?? null,
    notes: input.notes ?? null,
  });
}
