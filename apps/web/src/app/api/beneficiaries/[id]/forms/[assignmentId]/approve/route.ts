// POST /api/beneficiaries/[id]/forms/[assignmentId]/approve
// Approve a pending-approval form assignment. The service checks full approver
// eligibility (role ∩ approverRoles + office scope); no route-level shortcut.
// Gated on `form:beneficiary:*` update at route level (lightweight fast-path).

import { json } from '@/server/http/response';
import { ForbiddenError, ValidationError } from '@/server/http/errors';
import { withAuth } from '@/server/http/with-auth';
import { enforce } from '@/server/auth/acl';
import { approveFormSchema } from '@/server/http/schemas/beneficiary-form';
import { approveForm } from '@/server/services/beneficiary-form.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth<{ id: string; assignmentId: string }>(
  async ({ req, ctx, claims, params }) => {
    if (!(await enforce(claims.roles, 'form:beneficiary:*', 'update'))) {
      throw new ForbiddenError('forms_approve_denied');
    }
    const raw = await req.json().catch(() => {
      throw new ValidationError('invalid_json');
    });
    const { comment } = approveFormSchema.parse(raw);
    await approveForm(ctx, params.assignmentId, comment);
    return json({ ok: true });
  },
);
