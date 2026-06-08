/**
 * POST /api/form-engine/workbench-forms/[formId]/undo
 *
 * Per-field undo. Replays the most recent non-undone undo-log entry for the
 * acting user, restoring its `beforeState` onto the live form. The undo-log is
 * written by the autosave PUT path (see ../route.ts).
 *
 * Casbin: form-engine / author.
 */

import { json } from '@/server/http/response';
import { withAuth } from '@/server/http/with-auth';
import { undoFormEdit } from '@/server/services/form-engine/authoring.service';
import { enforceFe } from '../../../_helpers/fe-auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Params = { formId: string };

export const POST = withAuth<Params>(async ({ claims, ctx, params }) => {
  await enforceFe(claims.roles, 'author');
  const entry = await undoFormEdit(ctx, params.formId, claims.sub);
  return json({ ok: true, undone: entry !== null, entry });
});
