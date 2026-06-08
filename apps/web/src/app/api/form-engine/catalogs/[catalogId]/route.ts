/**
 * GET    /api/form-engine/catalogs/[catalogId]  — get a catalog
 * PUT    /api/form-engine/catalogs/[catalogId]  — update (partial, present-in-body semantics)
 * DELETE /api/form-engine/catalogs/[catalogId]  — delete + unlink catalogRef from all forms
 *
 * PUT uses present-in-body semantics for `title` and `note`: a key present in
 * the JSON body (even as null) is updated; an absent key is left unchanged. The
 * repository honours this via `'title' in data` / `'note' in data` checks.
 *
 * Casbin: form-engine / read (GET), form-engine / author (PUT, DELETE).
 */

import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { withAuth } from '@/server/http/with-auth';
import { feCatalogUpdateSchema } from '@/server/http/schemas/form-engine';
import {
  getFeCatalog,
  updateFeCatalog,
  deleteFeCatalog,
} from '@/server/services/form-engine/authoring.service';
import { enforceFe } from '../../_helpers/fe-auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Params = { catalogId: string };

export const GET = withAuth<Params>(async ({ claims, ctx, params }) => {
  await enforceFe(claims.roles, 'read');
  const catalog = await getFeCatalog(ctx, params.catalogId);
  return json(catalog);
}, { csrf: false });

export const PUT = withAuth<Params>(async ({ req, claims, ctx, params }) => {
  await enforceFe(claims.roles, 'author');
  const raw = await req.json().catch(() => {
    throw new ValidationError('invalid_json');
  });
  const input = feCatalogUpdateSchema.parse(raw);
  const catalog = await updateFeCatalog(ctx, params.catalogId, input);
  return json(catalog);
});

export const DELETE = withAuth<Params>(async ({ claims, ctx, params }) => {
  await enforceFe(claims.roles, 'author');
  await deleteFeCatalog(ctx, params.catalogId);
  return json({ ok: true });
});
