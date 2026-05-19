import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { savedSearchCreateSchema } from '@/server/http/schemas/address-book';
import {
  listSavedSearchesService,
  createSavedSearchService,
} from '@/server/services/address-book.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth(async ({ req, ctx, claims }) => {
  const officeId = req.nextUrl.searchParams.get('officeId') ?? undefined;
  const result = await listSavedSearchesService(ctx, claims.roles, claims.sub, officeId);
  return json(result);
});

export const POST = withAuth(async ({ req, ctx, claims }) => {
  const raw = await req.json().catch(() => { throw new ValidationError('invalid_json'); });
  const input = savedSearchCreateSchema.parse(raw);
  const result = await createSavedSearchService(ctx, claims.roles, claims.sub, input);
  return json(result, 201);
});
