/**
 * GET /api/form-engine/workbench-forms/[formId]/undo-status
 *
 * Returns undo/redo availability for the editor toolbar, scoped to the acting
 * user's undo-log history.
 *
 * Casbin: form-engine / read.
 */

import { json } from '@/server/http/response';
import { withAuth } from '@/server/http/with-auth';
import { getFormUndoStatus } from '@/server/services/form-engine/authoring.service';
import { enforceFe } from '../../../_helpers/fe-auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Params = { formId: string };

export const GET = withAuth<Params>(async ({ claims, ctx, params }) => {
  await enforceFe(claims.roles, 'read');
  const status = await getFormUndoStatus(ctx, params.formId, claims.sub);
  return json(status);
}, { csrf: false });
