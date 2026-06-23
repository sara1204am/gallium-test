// GET /api/forms/pending-validation
// Returns the set of form assignments in pending_approval state that the current
// user is eligible to approve (role ∩ approverRoles + office scope).
// Powers the global /validations page (sub-project C, Task 4).

import { ValidationError } from '@/server/http/errors';
import { json } from '@/server/http/response';
import { pendingValidationQuerySchema } from '@/server/http/schemas/beneficiary-form';
import { withAuth } from '@/server/http/with-auth';
import { listPendingValidation } from '@/server/services/beneficiary-form.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth(async ({ ctx, req }) => {
  const url = new URL(req.url);
  const parsed = pendingValidationQuerySchema.safeParse(Object.fromEntries(url.searchParams.entries()));
  if (!parsed.success) throw new ValidationError(parsed.error.message);
  const result = await listPendingValidation(ctx, { limit: parsed.data.limit });
  return json(result);
});
