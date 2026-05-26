// REQ-26: beneficiary Forms tab API.
//   GET  /api/beneficiaries/[id]/forms          → assignments + assignable forms
//   POST /api/beneficiaries/[id]/forms          → assign a published form
//
// L1 access enforcement: caller must have `read`/`update` on `form:beneficiary:*`.
// L2 visibility: hard-filtered on `beneficiaryId` so a beneficiary calling from
// the portal can only see/act on their own assignments.

import { json } from '@/server/http/response';
import { ForbiddenError, ValidationError } from '@/server/http/errors';
import { withAuth } from '@/server/http/with-auth';
import { enforce } from '@/server/auth/acl';
import { assignFormSchema } from '@/server/http/schemas/beneficiary-form';
import {
  assignForm,
  listAssignableForms,
  listAssignmentsForBeneficiary,
} from '@/server/services/beneficiary-form.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth<{ id: string }>(async ({ ctx, claims, params }) => {
  const { id } = params;
  if (!(await enforce(claims.roles, 'form:beneficiary:*', 'read'))) {
    throw new ForbiddenError('forms_list_denied');
  }
  const [items, assignable] = await Promise.all([
    listAssignmentsForBeneficiary(ctx, id),
    listAssignableForms(ctx),
  ]);
  return json({ items, assignable });
});

export const POST = withAuth<{ id: string }>(async ({ req, ctx, claims, params }) => {
  const { id } = params;
  if (!(await enforce(claims.roles, 'form:beneficiary:*', 'update'))) {
    throw new ForbiddenError('forms_assign_denied');
  }
  const raw = await req.json().catch(() => {
    throw new ValidationError('invalid_json');
  });
  const input = assignFormSchema.parse(raw);
  const row = await assignForm(ctx, claims.sub, {
    beneficiaryId: id,
    formDefinitionId: input.formDefinitionId,
    dueAt: input.dueAt ?? null,
    note: input.note ?? null,
  });
  return json(row, 201);
});
