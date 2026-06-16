import type { NextRequest } from 'next/server';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { withAuth } from '@/server/http/with-auth';
import { catalogDepSchema } from '@/server/http/schemas/catalog';
import { addDependencyService, removeDependencyService } from '@/server/services/catalog.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// POST /api/catalogs/[id]/deps — add a parent dependency
export const POST = withAuth<{ id: string }>(async ({ req, ctx, params }) => {
  const raw = await req.json().catch(() => { throw new ValidationError('invalid_json'); });
  const { parentId } = catalogDepSchema.parse(raw);
  await addDependencyService(ctx, params.id, parentId);
  return json({ ok: true });
});

// DELETE /api/catalogs/[id]/deps?parentId=... — remove a dependency
export const DELETE = withAuth<{ id: string }>(async ({ req, ctx, params }) => {
  const parentId = req.nextUrl.searchParams.get('parentId');
  if (!parentId) throw new ValidationError('parentId_required');
  await removeDependencyService(ctx, params.id, parentId);
  return json({ ok: true });
});
