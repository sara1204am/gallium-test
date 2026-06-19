import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { indicatorCreateSchema, outcomeListQuerySchema } from '@/server/http/schemas/outcome';
import { createIndicatorService, listIndicatorsService } from '@/server/services/outcome.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth(async ({ req, ctx }) => {
  const query = outcomeListQuerySchema.parse(Object.fromEntries(req.nextUrl.searchParams));
  return json(await listIndicatorsService(ctx, query));
});

export const POST = withAuth(async ({ req, ctx }) => {
  const raw = await req.json().catch(() => {
    throw new ValidationError('invalid_json');
  });
  const input = indicatorCreateSchema.parse(raw);
  return json(await createIndicatorService(ctx, input), 201);
});
