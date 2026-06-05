import { NextResponse } from 'next/server';
import { z } from 'zod';
import { ValidationError } from '@/server/http/errors';
import { json } from '@/server/http/response';
import { withAuth } from '@/server/http/with-auth';
import {
  listPinnedRowsService,
  pinRowService,
  reorderPinnedRowsService,
  unpinRowService,
} from '@/server/services/pinned-row.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const pinSchema = z.object({
  moduleId: z.string().min(1).max(100),
  rowId: z.string().min(1).max(50),
  position: z.number().int().min(0).optional(),
});

const unpinSchema = z.object({
  moduleId: z.string().min(1).max(100),
  rowId: z.string().min(1).max(50),
});

const reorderSchema = z.object({
  moduleId: z.string().min(1).max(100),
  orderedRowIds: z.array(z.string().max(50)).max(50),
});

async function body<T>(req: Request, schema: z.ZodType<T>): Promise<T> {
  return schema.parse(
    await req.json().catch(() => {
      throw new ValidationError('invalid_json');
    }),
  );
}

// GET /api/pinned-rows?moduleId= — list the user's pinned rows for a module.
export const GET = withAuth(async ({ req, ctx, claims }) => {
  const moduleId = req.nextUrl.searchParams.get('moduleId') ?? '';
  if (!moduleId) return NextResponse.json({ error: { code: 'module_id_required' } }, { status: 400 });
  return json(await listPinnedRowsService(ctx, claims.sub, moduleId));
});

// POST — pin a row (idempotent). Body: { moduleId, rowId, position? }.
export const POST = withAuth(async ({ req, ctx, claims }) => {
  const input = await body(req, pinSchema);
  const pinned = await pinRowService(ctx, { userId: claims.sub, ...input });
  return json(pinned, 201);
});

// PATCH — reorder pins. Body: { moduleId, orderedRowIds }.
export const PATCH = withAuth(async ({ req, ctx, claims }) => {
  const input = await body(req, reorderSchema);
  await reorderPinnedRowsService(ctx, claims.sub, input.moduleId, input.orderedRowIds);
  return json({ ok: true });
});

// DELETE — unpin a row. Body: { moduleId, rowId }.
export const DELETE = withAuth(async ({ req, ctx, claims }) => {
  const input = await body(req, unpinSchema);
  await unpinRowService(ctx, claims.sub, input.moduleId, input.rowId);
  return json({ ok: true });
});
