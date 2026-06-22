import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { bindingCreateSchema, bindingListQuerySchema } from '@/server/http/schemas/outcome';
import { createBindingService, listBindingsService } from '@/server/services/outcome.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth(async ({ req, ctx }) => {
  const query = bindingListQuerySchema.parse(Object.fromEntries(req.nextUrl.searchParams));
  return json(
    await listBindingsService(ctx, {
      formDefinitionId: query.formDefinitionId,
      cursor: query.cursor,
      limit: query.limit,
    }),
  );
});

export const POST = withAuth(async ({ req, ctx }) => {
  const raw = await req.json().catch(() => {
    throw new ValidationError('invalid_json');
  });
  const input = bindingCreateSchema.parse(raw);
  return json(await createBindingService(ctx, input), 201);
});
