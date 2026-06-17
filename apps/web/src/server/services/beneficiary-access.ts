// Shared access guard for beneficiary sub-resources (enrollments, engagements,
// case lifecycle, enrollment notes). Mirrors the IDOR-safe pattern used by
// beneficiary-note.service: enforce the action on `beneficiary:*`, then resolve
// the parent beneficiary inside the caller's office scope — a cross-tenant id
// returns 404 (never 403).
import type { RequestContext } from '../http/context';
import { ForbiddenError, NotFoundError } from '../http/errors';
import { enforce } from '../auth/acl';
import { resolveOfficeScope } from '../auth/office-scope';
import { findBeneficiaryById } from '../repositories/beneficiary.repository';

export async function assertBeneficiaryAccess(
  ctx: RequestContext,
  beneficiaryId: string,
  action: 'read' | 'write' | 'delete',
) {
  if (!(await enforce(ctx.user?.roles ?? [], 'beneficiary:*', action))) {
    throw new ForbiddenError(`beneficiary_${action}_denied`);
  }
  const officeIds = await resolveOfficeScope(ctx, 'beneficiary:*');
  const beneficiary = await findBeneficiaryById(ctx.prisma, beneficiaryId, { officeIds });
  if (!beneficiary) throw new NotFoundError(`Beneficiary ${beneficiaryId} not found`);
  return beneficiary;
}
