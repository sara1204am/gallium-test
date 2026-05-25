/**
 * GET /api/form-engine/services/[serviceId]/forms  — list form IDs assigned to a service
 * PUT /api/form-engine/services/[serviceId]/forms  — replace the full assignment list
 *
 * Returns an array of workbench-form `id` strings (not uids). PUT is a full
 * replace: existing assignments are deleted and re-created atomically.
 *
 * Casbin: form-engine / read (GET), form-engine / author (PUT).
 */

import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { withAuth } from '@/server/http/with-auth';
import { serviceFormsSchema } from '@/server/http/schemas/form-engine';
import {
  getServiceForms,
  setServiceForms,
} from '@/server/services/form-engine/authoring.service';
import { enforceFe } from '../../../_helpers/fe-auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Params = { serviceId: string };

export const GET = withAuth<Params>(async ({ claims, ctx, params }) => {
  await enforceFe(claims.roles, 'read');
  const formIds = await getServiceForms(ctx, params.serviceId);
  return json(formIds);
}, { csrf: false });

export const PUT = withAuth<Params>(async ({ req, claims, ctx, params }) => {
  await enforceFe(claims.roles, 'author');
  const raw = await req.json().catch(() => {
    throw new ValidationError('invalid_json');
  });
  const input = serviceFormsSchema.parse(raw);
  await setServiceForms(ctx, params.serviceId, input.formIds);
  return json({ ok: true });
});
