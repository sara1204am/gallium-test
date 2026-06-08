/**
 * GET    /api/form-engine/workbench-forms   — list forms, optional ?componentId / ?serviceId
 * POST   /api/form-engine/workbench-forms   — create a new workbench form
 * DELETE /api/form-engine/workbench-forms   — bulk-delete non-common-fields forms ("Reset workbench")
 *
 * Casbin: form-engine / read (GET), form-engine / author (POST, DELETE).
 */

import { z } from 'zod';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { withAuth } from '@/server/http/with-auth';
import { workbenchFormCreateSchema } from '@/server/http/schemas/form-engine';
import {
  listWorkbenchForms,
  createWorkbenchFormService,
  bulkDeleteWorkbenchFormsService,
} from '@/server/services/form-engine/authoring.service';
import { enforceFe } from '../_helpers/fe-auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const listQuerySchema = z.object({
  componentId: z.string().optional(),
  serviceId: z.string().optional(),
});

export const GET = withAuth(async ({ req, claims, ctx }) => {
  await enforceFe(claims.roles, 'read');
  const query = listQuerySchema.parse(
    Object.fromEntries(req.nextUrl.searchParams),
  );
  const forms = await listWorkbenchForms(ctx, query);
  return json(forms);
}, { csrf: false });

export const POST = withAuth(async ({ req, claims, ctx }) => {
  await enforceFe(claims.roles, 'author');
  const raw = await req.json().catch(() => {
    throw new ValidationError('invalid_json');
  });
  const input = workbenchFormCreateSchema.parse(raw);
  // The repository's create signature treats `componentId: null` and
  // `componentId: undefined` identically; the parsed input maps directly.
  const created = await createWorkbenchFormService(ctx, input);
  return json(created, 201);
});

export const DELETE = withAuth(async ({ claims, ctx }) => {
  await enforceFe(claims.roles, 'author');
  const deleted = await bulkDeleteWorkbenchFormsService(ctx);
  return json({ ok: true, deleted });
});
