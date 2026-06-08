/**
 * GET    /api/form-engine/components/[componentId]  — get a single component
 * PUT    /api/form-engine/components/[componentId]  — update a component
 * DELETE /api/form-engine/components/[componentId]  — delete a component
 *
 * A PUT carrying `commonFields` triggers a server-side resync of the
 * General-Information master form (handled inside the service).
 *
 * Casbin: form-engine / read (GET), form-engine / author (PUT, DELETE).
 */

import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { withAuth } from '@/server/http/with-auth';
import { componentUpdateSchema } from '@/server/http/schemas/form-engine';
import {
  getComponent,
  updateComponentService,
  deleteComponentService,
} from '@/server/services/form-engine/authoring.service';
import { enforceFe } from '../../_helpers/fe-auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Params = { componentId: string };

export const GET = withAuth<Params>(async ({ claims, ctx, params }) => {
  await enforceFe(claims.roles, 'read');
  const component = await getComponent(ctx, params.componentId);
  return json(component);
}, { csrf: false });

export const PUT = withAuth<Params>(async ({ req, claims, ctx, params }) => {
  await enforceFe(claims.roles, 'author');
  const raw = await req.json().catch(() => {
    throw new ValidationError('invalid_json');
  });
  const input = componentUpdateSchema.parse(raw);
  const component = await updateComponentService(ctx, params.componentId, input);
  return json(component);
});

export const DELETE = withAuth<Params>(async ({ claims, ctx, params }) => {
  await enforceFe(claims.roles, 'author');
  await deleteComponentService(ctx, params.componentId);
  return json({ ok: true });
});
