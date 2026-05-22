// REQ-26: GET /api/beneficiaries/[id]/forms — list every form assignment
// (and its latest response) for a beneficiary. Powers the Forms tab on the
// beneficiary detail page.
//
// L1 access enforcement: caller must have `read` on `form:beneficiary:*`.
// L2 visibility: hard-filtered on `beneficiaryId` so a beneficiary calling
// from the portal can only see their own assignments.

import { json } from '@/server/http/response';
import { ForbiddenError } from '@/server/http/errors';
import { withAuth } from '@/server/http/with-auth';
import { enforce } from '@/server/auth/acl';
import { listAssignmentsForBeneficiary } from '@/server/services/beneficiary-form.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth<{ id: string }>(async ({ ctx, params }) => {
  const { id } = params;
  const allowed = await enforce(ctx.user?.roles ?? [], 'form:beneficiary:*', 'read');
  if (!allowed) throw new ForbiddenError('forms_list_denied');
  const rows = await listAssignmentsForBeneficiary(ctx, id);
  return json({ items: rows });
});
