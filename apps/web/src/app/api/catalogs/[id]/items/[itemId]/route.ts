import type { NextRequest } from 'next/server';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { withAuth } from '@/server/http/with-auth';
import { itemUpdateSchema } from '@/server/http/schemas/catalog';
import { deleteItemService, updateItemService } from '@/server/services/catalog.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const PUT = withAuth<{ id: string; itemId: string }>(async ({ req, ctx, params }) => {
  const raw = await req.json().catch(() => { throw new ValidationError('invalid_json'); });
  const input = itemUpdateSchema.parse(raw);
  const row = await updateItemService(ctx, params.id, params.itemId, input);
  return json(row);
});

export const DELETE = withAuth<{ id: string; itemId: string }>(async ({ ctx, params }) => {
  await deleteItemService(ctx, params.id, params.itemId);
  return json({ ok: true });
});
