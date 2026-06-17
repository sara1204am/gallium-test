import type { NextRequest } from 'next/server';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { withAuth } from '@/server/http/with-auth';
import { catalogUpdateSchema } from '@/server/http/schemas/catalog';
import {
  deleteCatalogService,
  getCatalogService,
  updateCatalogService,
} from '@/server/services/catalog.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth<{ id: string }>(async ({ ctx, params }) => {
  const row = await getCatalogService(ctx, params.id);
  return json(row);
}, { csrf: false });

export const PUT = withAuth<{ id: string }>(async ({ req, ctx, params }) => {
  const raw = await req.json().catch(() => { throw new ValidationError('invalid_json'); });
  const input = catalogUpdateSchema.parse(raw);
  const row = await updateCatalogService(ctx, params.id, input);
  return json(row);
});

export const DELETE = withAuth<{ id: string }>(async ({ ctx, params }) => {
  await deleteCatalogService(ctx, params.id);
  return json({ ok: true });
});
