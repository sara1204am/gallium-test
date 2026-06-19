// Service: list staff users who are assigned to a given office and can be
// selected as the assignedWorker on a beneficiary case.
//
// Authorization: caller must have beneficiary write permission (same guard used
// by all beneficiary sub-resource services). The requested officeId is also
// validated against the caller's office scope to prevent IDOR — scoped callers
// may only query offices within their reachable set; admins may query any.
import type { RequestContext } from '../http/context';
import { ForbiddenError } from '../http/errors';
import { enforce } from '../auth/acl';
import { resolveOfficeScope } from '../auth/office-scope';

export interface AssignableWorkerRow {
  id: string;
  name: string;
}

export async function listAssignableWorkersService(
  ctx: RequestContext,
  officeId: string,
): Promise<AssignableWorkerRow[]> {
  if (!(await enforce(ctx.user?.roles ?? [], 'beneficiary:*', 'write'))) {
    throw new ForbiddenError('beneficiary_write_denied');
  }

  // Validate the requested officeId is within the caller's scope.
  // resolveOfficeScope returns undefined for admins (unrestricted) — they may
  // query any office. For scoped callers it returns the reachable office id set;
  // if the requested id is not in that set, reject as forbidden.
  const scope = await resolveOfficeScope(ctx, 'beneficiary:*');
  if (scope !== undefined && !scope.includes(officeId)) {
    throw new ForbiddenError('office_out_of_scope');
  }

  // Query active, non-deleted users linked to the given office via the
  // user_office join table. Filter softDelete=false on both sides.
  const links = await ctx.prisma.user_office.findMany({
    where: {
      officeId,
      softDelete: false,
      user: {
        softDelete: false,
        status: 'active',
      },
    },
    select: {
      user: {
        select: {
          id: true,
          firstName: true,
          lastName: true,
          username: true,
        },
      },
    },
    orderBy: [
      { user: { firstName: 'asc' } },
      { user: { lastName: 'asc' } },
    ],
    take: 500,
  });

  return links
    .filter((l) => l.user !== null)
    .map((l) => {
      const u = l.user!;
      const fullName = [u.firstName, u.lastName].filter(Boolean).join(' ').trim();
      return {
        id: u.id,
        name: fullName || u.username || u.id,
      };
    });
}
