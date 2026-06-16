import type { NextRequest } from 'next/server';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { withAuth } from '@/server/http/with-auth';
import { itemCreateSchema, itemListQuerySchema } from '@/server/http/schemas/catalog';
import { createItemService, listItemsService } from '@/server/services/catalog.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth<{ id: string }>(async ({ req, ctx, params }) => {
  const raw = Object.fromEntries(req.nextUrl.searchParams);
  const query = itemListQuerySchema.parse(raw);
  const rows = await listItemsService(ctx, params.id, {
    parentItemId: query.parentItemId,
    activeOnly: query.activeOnly,
  });
  return json(rows);
}, { csrf: false });

export const POST = withAuth<{ id: string }>(async ({ req, ctx, params }) => {
  const raw = await req.json().catch(() => { throw new ValidationError('invalid_json'); });
  const input = itemCreateSchema.parse(raw);
  const row = await createItemService(ctx, params.id, input);
  return json(row, 201);
});
