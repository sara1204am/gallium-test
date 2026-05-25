/**
 * POST /api/form-engine/workbench-forms/[formId]/redo
 *
 * Redo complement to /undo. Replays the most recently undone undo-log entry for
 * the acting user, re-applying its `afterState` onto the live form.
 *
 * Casbin: form-engine / author.
 */

import { json } from '@/server/http/response';
import { withAuth } from '@/server/http/with-auth';
import { redoFormEdit } from '@/server/services/form-engine/authoring.service';
import { enforceFe } from '../../../_helpers/fe-auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Params = { formId: string };

export const POST = withAuth<Params>(async ({ claims, ctx, params }) => {
  await enforceFe(claims.roles, 'author');
  const entry = await redoFormEdit(ctx, params.formId, claims.sub);
  return json({ ok: true, redone: entry !== null, entry });
});
