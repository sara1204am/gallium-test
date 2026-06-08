/**
 * GET  /api/form-engine/services  — list services, optional ?componentId filter
 * POST /api/form-engine/services  — create a service
 *
 * Casbin: form-engine / read (GET), form-engine / author (POST).
 */

import { z } from 'zod';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { withAuth } from '@/server/http/with-auth';
import { serviceCreateSchema } from '@/server/http/schemas/form-engine';
import {
  listServices,
  createServiceService,
} from '@/server/services/form-engine/authoring.service';
import { enforceFe } from '../_helpers/fe-auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const listQuerySchema = z.object({ componentId: z.string().optional() });

export const GET = withAuth(async ({ req, claims, ctx }) => {
  await enforceFe(claims.roles, 'read');
  const query = listQuerySchema.parse(
    Object.fromEntries(req.nextUrl.searchParams),
  );
  const services = await listServices(ctx, query.componentId);
  return json(services);
}, { csrf: false });

export const POST = withAuth(async ({ req, claims, ctx }) => {
  await enforceFe(claims.roles, 'author');
  const raw = await req.json().catch(() => {
    throw new ValidationError('invalid_json');
  });
  const input = serviceCreateSchema.parse(raw);
  const service = await createServiceService(ctx, input);
  return json(service, 201);
});
