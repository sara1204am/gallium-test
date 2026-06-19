// POST /api/beneficiaries/[id]/forms/[assignmentId]/draft
// Save or update a draft form response for a beneficiary assignment.
// Gated on `form:beneficiary:*` update; the service performs the full
// assertBeneficiaryAccess (role + office scope) guard.

import { json } from '@/server/http/response';
import { ForbiddenError, ValidationError } from '@/server/http/errors';
import { withAuth } from '@/server/http/with-auth';
import { enforce } from '@/server/auth/acl';
import { formValuesSchema } from '@/server/http/schemas/beneficiary-form';
import { saveDraft } from '@/server/services/beneficiary-form.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth<{ id: string; assignmentId: string }>(
  async ({ req, ctx, claims, params }) => {
    if (!(await enforce(claims.roles, 'form:beneficiary:*', 'update'))) {
      throw new ForbiddenError('forms_draft_denied');
    }
    const raw = await req.json().catch(() => {
      throw new ValidationError('invalid_json');
    });
    const { values } = formValuesSchema.parse(raw);
    const result = await saveDraft(ctx, params.assignmentId, values);
    return json(result, 200);
  },
);
