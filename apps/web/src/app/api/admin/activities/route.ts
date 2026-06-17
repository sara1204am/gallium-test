import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { orgCreateSchema, orgListQuerySchema } from '@/server/http/schemas/organization';
import { createActivityService, listActivitiesService } from '@/server/services/activity.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth(async ({ req, ctx }) => {
  const query = orgListQuerySchema.parse(Object.fromEntries(req.nextUrl.searchParams));
  return json(await listActivitiesService(ctx, query));
});

export const POST = withAuth(async ({ req, ctx }) => {
  const raw = await req.json().catch(() => {
    throw new ValidationError('invalid_json');
  });
  const input = orgCreateSchema.parse(raw);
  return json(await createActivityService(ctx, input), 201);
});
