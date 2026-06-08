// REQ-26: beneficiary Forms tab — per-assignment actions.
//   PATCH  /api/beneficiaries/[id]/forms/[assignmentId]  → mark completed
//   DELETE /api/beneficiaries/[id]/forms/[assignmentId]  → unassign
//
// L1: caller must have `update`/`delete` on `form:beneficiary:*`.

import { json } from '@/server/http/response';
import { ForbiddenError, ValidationError } from '@/server/http/errors';
import { withAuth } from '@/server/http/with-auth';
import { enforce } from '@/server/auth/acl';
import { updateAssignmentSchema } from '@/server/http/schemas/beneficiary-form';
import {
  deleteAssignment,
  markCompleted,
} from '@/server/services/beneficiary-form.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const PATCH = withAuth<{ id: string; assignmentId: string }>(
  async ({ req, ctx, claims, params }) => {
    if (!(await enforce(claims.roles, 'form:beneficiary:*', 'update'))) {
      throw new ForbiddenError('forms_update_denied');
    }
    const raw = await req.json().catch(() => {
      throw new ValidationError('invalid_json');
    });
    updateAssignmentSchema.parse(raw);
    await markCompleted(ctx, params.assignmentId);
    return json({ ok: true });
  },
);

export const DELETE = withAuth<{ id: string; assignmentId: string }>(
  async ({ ctx, claims, params }) => {
    if (!(await enforce(claims.roles, 'form:beneficiary:*', 'delete'))) {
      throw new ForbiddenError('forms_delete_denied');
    }
    await deleteAssignment(ctx, params.assignmentId);
    return json({ ok: true });
  },
);
