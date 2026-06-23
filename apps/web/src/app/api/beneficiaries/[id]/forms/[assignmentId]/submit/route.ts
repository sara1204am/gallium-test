// POST /api/beneficiaries/[id]/forms/[assignmentId]/submit
// Submit a beneficiary form assignment. If the form requires approval the
// assignment transitions to pending_approval; otherwise it auto-approves.
// Gated on `form:beneficiary:*` update.

import { json } from '@/server/http/response';
import { ForbiddenError, ValidationError } from '@/server/http/errors';
import { withAuth } from '@/server/http/with-auth';
import { enforce } from '@/server/auth/acl';
import { formValuesSchema } from '@/server/http/schemas/beneficiary-form';
import { submitForm } from '@/server/services/beneficiary-form.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth<{ id: string; assignmentId: string }>(
  async ({ req, ctx, claims, params }) => {
    if (!(await enforce(claims.roles, 'form:beneficiary:*', 'update'))) {
      throw new ForbiddenError('forms_submit_denied');
    }
    const raw = await req.json().catch(() => {
      throw new ValidationError('invalid_json');
    });
    const { values } = formValuesSchema.parse(raw);
    const result = await submitForm(ctx, params.assignmentId, values);
    return json(result, 200);
  },
);
