/**
 * POST /api/form-engine/components/[componentId]/general-info-form/sync
 *
 * Creates (or refreshes) the role='common-fields' workbench form whose schema
 * tracks the component's `commonFields` JSONB column. Idempotent — safe to call
 * after any PUT to the component's commonFields.
 *
 * Casbin: form-engine / author.
 */

import { json } from '@/server/http/response';
import { withAuth } from '@/server/http/with-auth';
import { syncGeneralInfoFormService } from '@/server/services/form-engine/authoring.service';
import { enforceFe } from '../../../../_helpers/fe-auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Params = { componentId: string };

export const POST = withAuth<Params>(async ({ claims, ctx, params }) => {
  await enforceFe(claims.roles, 'author');
  const result = await syncGeneralInfoFormService(ctx, params.componentId);
  return json({ ok: true, ...result });
});
