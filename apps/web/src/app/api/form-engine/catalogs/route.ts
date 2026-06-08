/**
 * GET  /api/form-engine/catalogs   — list catalogs, optional ?componentId filter
 * POST /api/form-engine/catalogs   — create a catalog (mints stable uid + option uids)
 *
 * Casbin: form-engine / read (GET), form-engine / author (POST).
 */

import { z } from 'zod';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { withAuth } from '@/server/http/with-auth';
import { feCatalogCreateSchema } from '@/server/http/schemas/form-engine';
import {
  listFeCatalogs,
  createFeCatalog,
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
  const catalogs = await listFeCatalogs(ctx, query.componentId);
  return json(catalogs);
}, { csrf: false });

export const POST = withAuth(async ({ req, claims, ctx }) => {
  await enforceFe(claims.roles, 'author');
  const raw = await req.json().catch(() => {
    throw new ValidationError('invalid_json');
  });
  const input = feCatalogCreateSchema.parse(raw);
  const catalog = await createFeCatalog(ctx, input);
  return json(catalog, 201);
});
