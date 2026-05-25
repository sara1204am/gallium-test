/**
 * POST /api/form-engine/workbench-forms/[formId]/approve
 *
 * Reviewer Mode "approve" stamp. Sets reviewerApproved = true and captures the
 * approver's identity + timestamp. Idempotent.
 *
 * Casbin: form-engine / author.
 */

import { json } from '@/server/http/response';
import { withAuth } from '@/server/http/with-auth';
import { approveWorkbenchFormService } from '@/server/services/form-engine/authoring.service';
import { enforceFe } from '../../../_helpers/fe-auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Params = { formId: string };

export const POST = withAuth<Params>(async ({ claims, ctx, params }) => {
  await enforceFe(claims.roles, 'author');
  await approveWorkbenchFormService(ctx, params.formId, claims.email);
  return json({ ok: true, formId: params.formId });
});
