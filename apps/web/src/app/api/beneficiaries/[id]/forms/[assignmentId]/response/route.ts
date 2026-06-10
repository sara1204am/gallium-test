import { z } from 'zod';
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ForbiddenError, ValidationError } from '@/server/http/errors';
import { enforce } from '@/server/auth/acl';
import { submitBeneficiaryFormResponse } from '@/server/services/beneficiary-form-response.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const bodySchema = z.object({ values: z.record(z.string(), z.unknown()) }).strict();

// Staff fill/edit of an assigned form, stored as the beneficiary's data.
export const POST = withAuth<{ id: string; assignmentId: string }>(async ({ req, ctx, claims, params }) => {
  if (!(await enforce(claims.roles, 'form:beneficiary:*', 'update'))) {
    throw new ForbiddenError('forms_submit_denied');
  }
  const raw = await req.json().catch(() => { throw new ValidationError('invalid_json'); });
  const { values } = bodySchema.parse(raw);
  const result = await submitBeneficiaryFormResponse(ctx, params.id, params.assignmentId, values);
  return json(result, 201);
});
