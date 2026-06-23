// POST /api/beneficiaries/[id]/forms/[assignmentId]/reject
// Reject a pending-approval form assignment with a required reason. The filler
// may then re-submit → back to pending_approval. Eligibility is enforced by the
// service (role ∩ approverRoles + office scope).

import { json } from '@/server/http/response';
import { ForbiddenError, ValidationError } from '@/server/http/errors';
import { withAuth } from '@/server/http/with-auth';
import { enforce } from '@/server/auth/acl';
import { rejectFormSchema } from '@/server/http/schemas/beneficiary-form';
import { rejectForm } from '@/server/services/beneficiary-form.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth<{ id: string; assignmentId: string }>(
  async ({ req, ctx, claims, params }) => {
    if (!(await enforce(claims.roles, 'form:beneficiary:*', 'update'))) {
      throw new ForbiddenError('forms_reject_denied');
    }
    const raw = await req.json().catch(() => {
      throw new ValidationError('invalid_json');
    });
    const { reason } = rejectFormSchema.parse(raw);
    await rejectForm(ctx, params.assignmentId, reason);
    return json({ ok: true });
  },
);
