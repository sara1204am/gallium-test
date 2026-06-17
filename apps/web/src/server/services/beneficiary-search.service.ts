import type { RequestContext } from '../http/context';
import { ForbiddenError } from '../http/errors';
import { enforce } from '../auth/acl';
import { resolveOfficeScope } from '../auth/office-scope';

export interface BeneficiarySearchHit {
  id: string;
  firstName: string | null;
  lastName: string | null;
  email: string | null;
  officeId: string | null;
}

export async function searchBeneficiariesService(
  ctx: RequestContext,
  q: string,
  limit: number,
): Promise<BeneficiarySearchHit[]> {
  if (!(await enforce(ctx.user?.roles ?? [], 'beneficiary:*', 'read'))) {
    throw new ForbiddenError('beneficiary_read_denied');
  }
  const officeIds = await resolveOfficeScope(ctx, 'beneficiary:*');
  return ctx.prisma.beneficiary.findMany({
    where: {
      softDelete: false,
      ...(officeIds ? { officeId: { in: officeIds } } : {}),
      OR: [
        { firstName: { contains: q, mode: 'insensitive' } },
        { lastName: { contains: q, mode: 'insensitive' } },
        { email: { contains: q, mode: 'insensitive' } },
        { username: { contains: q, mode: 'insensitive' } },
      ],
    },
    select: { id: true, firstName: true, lastName: true, email: true, officeId: true },
    orderBy: { lastName: 'asc' },
    take: limit,
  });
}
