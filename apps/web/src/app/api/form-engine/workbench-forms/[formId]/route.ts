/**
 * GET    /api/form-engine/workbench-forms/[formId]  — get a single workbench form
 * PUT    /api/form-engine/workbench-forms/[formId]  — autosave update (partial)
 * DELETE /api/form-engine/workbench-forms/[formId]  — delete (blocks common-fields forms)
 *
 * PUT semantics: only fields present in the body are updated. Field UIDs,
 * choice-list UIDs, and commonFieldRef propagation are repository concerns; a
 * `schema` autosave also records an undo-log checkpoint (handled in the service).
 *
 * Casbin: form-engine / read (GET), form-engine / author (PUT, DELETE).
 */

import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { withAuth } from '@/server/http/with-auth';
import { workbenchFormAutosaveSchema } from '@/server/http/schemas/form-engine';
import {
  getWorkbenchForm,
  autosaveWorkbenchForm,
  deleteWorkbenchFormService,
} from '@/server/services/form-engine/authoring.service';
import { enforceFe } from '../../_helpers/fe-auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Params = { formId: string };

export const GET = withAuth<Params>(async ({ claims, ctx, params }) => {
  await enforceFe(claims.roles, 'read');
  const form = await getWorkbenchForm(ctx, params.formId);
  return json(form);
}, { csrf: false });

export const PUT = withAuth<Params>(async ({ req, claims, ctx, params }) => {
  await enforceFe(claims.roles, 'author');
  const raw = await req.json().catch(() => {
    throw new ValidationError('invalid_json');
  });
  const input = workbenchFormAutosaveSchema.parse(raw);
  await autosaveWorkbenchForm(ctx, params.formId, claims.sub, claims.email, input);
  return json({ ok: true });
});

export const DELETE = withAuth<Params>(async ({ claims, ctx, params }) => {
  await enforceFe(claims.roles, 'author');
  await deleteWorkbenchFormService(ctx, params.formId);
  return json({ ok: true });
});
