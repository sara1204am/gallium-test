/**
 * GET    /api/form-engine/services/[serviceId]  — get a service
 * PUT    /api/form-engine/services/[serviceId]  — update a service (partial)
 * DELETE /api/form-engine/services/[serviceId]  — delete a service + junction rows
 *
 * PUT uses present-in-body semantics for nullable branding fields: a key present
 * in the JSON body (even as null) is updated; an absent key is left unchanged.
 * The repository honours this via `'<field>' in data` checks.
 *
 * Casbin: form-engine / read (GET), form-engine / author (PUT, DELETE).
 */

import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { withAuth } from '@/server/http/with-auth';
import { serviceUpdateSchema } from '@/server/http/schemas/form-engine';
import {
  getService,
  updateServiceService,
  deleteServiceService,
} from '@/server/services/form-engine/authoring.service';
import { enforceFe } from '../../_helpers/fe-auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Params = { serviceId: string };

export const GET = withAuth<Params>(async ({ claims, ctx, params }) => {
  await enforceFe(claims.roles, 'read');
  const service = await getService(ctx, params.serviceId);
  return json(service);
}, { csrf: false });

export const PUT = withAuth<Params>(async ({ req, claims, ctx, params }) => {
  await enforceFe(claims.roles, 'author');
  const raw = await req.json().catch(() => {
    throw new ValidationError('invalid_json');
  });
  // parse() preserves present-in-body keys (incl. explicit null) so the
  // repository's branding sentinels (`'color' in data`) keep working.
  const input = serviceUpdateSchema.parse(raw);
  const service = await updateServiceService(ctx, params.serviceId, input);
  return json(service);
});

export const DELETE = withAuth<Params>(async ({ claims, ctx, params }) => {
  await enforceFe(claims.roles, 'author');
  await deleteServiceService(ctx, params.serviceId);
  return json({ ok: true });
});
