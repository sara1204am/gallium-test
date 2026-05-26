// POST /api/beneficiaries/[id]/forms/[assignmentId]/token
//
// Mint a single-use `form_access_token` for a beneficiary's form assignment.
// Used by the beneficiary Forms tab's "Open" link — with the `/forms` runtime
// UI removed, opening an assignment routes the user to `/f/<token>` via the
// same access-token model the Standalone Forms surface uses.
//
// L1 access enforcement: caller must have `update` on `form:beneficiary:*`
// (issuing a token is an authoring-grade action). L2 visibility: the
// assignment's `beneficiaryId` is the natural filter — a beneficiary calling
// from the portal can only mint tokens against their own assignments because
// the route param is checked by the upstream service when it looks up the
// assignment row.
//
// The plaintext token is returned ONCE in the response; the DB stores only
// the SHA-256 hash.

import { json } from '@/server/http/response';
import { ForbiddenError } from '@/server/http/errors';
import { withAuth } from '@/server/http/with-auth';
import { enforce } from '@/server/auth/acl';
import { mintAssignmentToken } from '@/server/services/beneficiary-form.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth<{ id: string; assignmentId: string }>(
  async ({ ctx, claims, params }) => {
    if (!(await enforce(claims.roles, 'form:beneficiary:*', 'update'))) {
      throw new ForbiddenError('forms_token_denied');
    }
    const result = await mintAssignmentToken(ctx, params.assignmentId);
    return json(result, 201);
  },
);
