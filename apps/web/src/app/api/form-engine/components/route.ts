/**
 * GET  /api/form-engine/components  — list all components for the singleton project
 * POST /api/form-engine/components  — create a new component
 *
 * Casbin: form-engine / read (GET), form-engine / author (POST).
 */

import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { withAuth } from '@/server/http/with-auth';
import { componentCreateSchema } from '@/server/http/schemas/form-engine';
import {
  listComponents,
  createComponentService,
} from '@/server/services/form-engine/authoring.service';
import { enforceFe } from '../_helpers/fe-auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth(async ({ claims, ctx }) => {
  await enforceFe(claims.roles, 'read');
  const components = await listComponents(ctx);
  return json(components);
}, { csrf: false });

export const POST = withAuth(async ({ req, claims, ctx }) => {
  await enforceFe(claims.roles, 'author');
  const raw = await req.json().catch(() => {
    throw new ValidationError('invalid_json');
  });
  const input = componentCreateSchema.parse(raw);
  const component = await createComponentService(ctx, input);
  return json(component, 201);
});
