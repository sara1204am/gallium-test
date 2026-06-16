import type { NextRequest } from 'next/server';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { withAuth } from '@/server/http/with-auth';
import { catalogCreateSchema } from '@/server/http/schemas/catalog';
import { createCatalogService, listCatalogsService } from '@/server/services/catalog.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth(async ({ ctx }) => {
  const rows = await listCatalogsService(ctx);
  return json(rows);
});

export const POST = withAuth(async ({ req, ctx }) => {
  const raw = await req.json().catch(() => { throw new ValidationError('invalid_json'); });
  const input = catalogCreateSchema.parse(raw);
  const row = await createCatalogService(ctx, input);
  return json(row, 201);
});
