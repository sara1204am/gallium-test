import { NextResponse } from 'next/server';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { withAuth } from '@/server/http/with-auth';
import { libraryUpdateSchema } from '@/server/http/schemas/library';
import { getItem, updateItemService, deleteItemService } from '@/server/services/library.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth<{ id: string }>(async ({ ctx, claims, params }) => {
  return json(await getItem(ctx, claims.roles, params.id));
}, { csrf: false });

export const PUT = withAuth<{ id: string }>(async ({ req, ctx, claims, params }) => {
  const raw = await req.json().catch(() => { throw new ValidationError('invalid_json'); });
  const input = libraryUpdateSchema.parse(raw);
  return json(await updateItemService(ctx, claims.roles, params.id, input));
});

export const DELETE = withAuth<{ id: string }>(async ({ ctx, claims, params }) => {
  await deleteItemService(ctx, claims.roles, params.id);
  return new NextResponse(null, { status: 204 });
});
