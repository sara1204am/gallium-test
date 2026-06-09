import { z } from 'zod';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { withAuth } from '@/server/http/with-auth';
import { getDetail, softDeleteDocument, updateMetadata } from '@/server/services/dms.service';
import { dmsTagsSchema } from '@ga10/shared';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth<{ id: string }>(async ({ ctx, claims, params }) => {
  const { id } = params;
  const result = await getDetail(ctx, claims.roles, id);
  return json(result);
});

const updateMetadataSchema = z
  .object({
    name: z.string().min(1).max(100).optional(),
    description: z.string().max(2000).nullable().optional(),
    categoryCt: z.string().max(100).nullable().optional(),
    tags: dmsTagsSchema.optional(),
  })
  .strict();

export const PATCH = withAuth<{ id: string }>(async ({ req, ctx, claims, params }) => {
  const { id } = params;
  const raw = await req.json().catch(() => {
    throw new ValidationError('invalid_json');
  });
  const input = updateMetadataSchema.parse(raw);
  const result = await updateMetadata(ctx, claims.roles, id, input);
  return json(result);
});

export const DELETE = withAuth<{ id: string }>(async ({ ctx, claims, params }) => {
  const { id } = params;
  const result = await softDeleteDocument(ctx, claims.roles, id);
  return json(result);
});
