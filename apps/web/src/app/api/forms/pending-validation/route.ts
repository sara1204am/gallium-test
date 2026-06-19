// GET /api/forms/pending-validation
// Returns the set of form assignments in pending_approval state that the current
// user is eligible to approve (role ∩ approverRoles + office scope).
// Powers the global /validations page (sub-project C, Task 4).

import { json } from '@/server/http/response';
import { withAuth } from '@/server/http/with-auth';
import { listPendingValidation } from '@/server/services/beneficiary-form.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth(async ({ ctx, req }) => {
  const url = new URL(req.url);
  const limitParam = url.searchParams.get('limit');
  const limit = limitParam ? Math.min(Number(limitParam), 200) : undefined;
  const result = await listPendingValidation(ctx, { limit });
  return json(result);
});
