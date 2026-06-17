import type { RequestContext } from '../http/context';
import { ConflictError } from '../http/errors';
import { assertBeneficiaryAccess } from './beneficiary-access';
import { countActive } from '../repositories/center-enrollment.repository';
import { countMissingRequiredDocs } from './required-doc.service';

const CASE_SELECT = {
  id: true,
  caseStatus: true,
  caseClosedAt: true,
  caseClosedBy: true,
  caseCloseReason: true,
  caseArchivedAt: true,
  caseArchivedBy: true,
} as const;

export interface ClosePreconditions {
  activeEnrollments: number;
  // NOTE: el legacy también bloqueaba por formularios en borrador. `draftForms`
  // queda en 0 hasta mapear el estado de form-assignment (borrador vive en `note`).
  draftForms: number;
  missingRequiredDocs: number;
  canClose: boolean;
}

export async function closePreconditionsService(
  ctx: RequestContext,
  beneficiaryId: string,
): Promise<ClosePreconditions> {
  await assertBeneficiaryAccess(ctx, beneficiaryId, 'read');
  const [activeEnrollments, missingRequiredDocs] = await Promise.all([
    countActive(ctx.prisma, beneficiaryId),
    countMissingRequiredDocs(ctx, beneficiaryId),
  ]);
  return {
    activeEnrollments,
    draftForms: 0,
    missingRequiredDocs,
    canClose: activeEnrollments === 0 && missingRequiredDocs === 0,
  };
}

export async function closeCaseService(ctx: RequestContext, beneficiaryId: string, reason?: string | null) {
  await assertBeneficiaryAccess(ctx, beneficiaryId, 'write');
  const [activeEnrollments, missingRequiredDocs] = await Promise.all([
    countActive(ctx.prisma, beneficiaryId),
    countMissingRequiredDocs(ctx, beneficiaryId),
  ]);
  if (activeEnrollments > 0 || missingRequiredDocs > 0) {
    throw new ConflictError('close_preconditions_unmet', { activeEnrollments, missingRequiredDocs });
  }
  return ctx.prisma.beneficiary.update({
    where: { id: beneficiaryId },
    data: {
      caseStatus: 'closed',
      caseClosedAt: new Date(),
      caseClosedBy: ctx.user?.id ?? null,
      caseCloseReason: reason ?? null,
    },
    select: CASE_SELECT,
  });
}

export async function reopenCaseService(ctx: RequestContext, beneficiaryId: string) {
  await assertBeneficiaryAccess(ctx, beneficiaryId, 'write');
  return ctx.prisma.beneficiary.update({
    where: { id: beneficiaryId },
    data: { caseStatus: 'open', caseClosedAt: null, caseClosedBy: null, caseCloseReason: null },
    select: CASE_SELECT,
  });
}

export async function archiveCaseService(ctx: RequestContext, beneficiaryId: string) {
  await assertBeneficiaryAccess(ctx, beneficiaryId, 'write');
  return ctx.prisma.beneficiary.update({
    where: { id: beneficiaryId },
    data: { caseStatus: 'archived', caseArchivedAt: new Date(), caseArchivedBy: ctx.user?.id ?? null },
    select: CASE_SELECT,
  });
}

export async function unarchiveCaseService(ctx: RequestContext, beneficiaryId: string) {
  await assertBeneficiaryAccess(ctx, beneficiaryId, 'write');
  return ctx.prisma.beneficiary.update({
    where: { id: beneficiaryId },
    data: { caseStatus: 'open', caseArchivedAt: null, caseArchivedBy: null },
    select: CASE_SELECT,
  });
}
