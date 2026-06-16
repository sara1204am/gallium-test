import type { NextRequest } from 'next/server';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { withAuth } from '@/server/http/with-auth';
import { catalogCloneSchema } from '@/server/http/schemas/catalog';
import { cloneCatalogService } from '@/server/services/catalog.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth(async ({ req, ctx }) => {
  const body = await req.json().catch(() => { throw new ValidationError('invalid_json'); });
  const input = catalogCloneSchema.parse(body);
  const created = await cloneCatalogService(ctx, {
    catalogId: input.catalogId,
    newCode: input.newCode,
    newName: input.newName,
  });
  return json(created, 201);
});
