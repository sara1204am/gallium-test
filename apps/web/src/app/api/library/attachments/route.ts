import type { NextRequest } from 'next/server';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { withAuth } from '@/server/http/with-auth';
import { z } from 'zod';
import { libraryAttachSchema } from '@/server/http/schemas/library';
import { listAttachments, attachLibraryItem } from '@/server/services/library.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const querySchema = z.object({
  entityType: z.string().max(50),
  entityId: z.string().max(50),
});

export const GET = withAuth(async ({ req, ctx, claims }) => {
  const { entityType, entityId } = querySchema.parse({
    entityType: req.nextUrl.searchParams.get('entityType'),
    entityId: req.nextUrl.searchParams.get('entityId'),
  });
  return json(await listAttachments(ctx, claims.roles, entityType, entityId));
}, { csrf: false });

export const POST = withAuth(async ({ req, ctx, claims }) => {
  const raw = await req.json().catch(() => { throw new ValidationError('invalid_json'); });
  const input = libraryAttachSchema.parse(raw);
  const result = await attachLibraryItem(ctx, claims.roles, claims.sub, input);
  return json(result, 201);
});
