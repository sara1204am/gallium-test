import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { reportDefinitionCreateSchema, reportDefinitionListSchema } from '@/server/http/schemas/report-definition';
import { createDefinitionService, listDefinitionsService } from '@/server/services/report-definition.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth(async ({ req, ctx }) => {
  const query = reportDefinitionListSchema.parse(Object.fromEntries(req.nextUrl.searchParams));
  return json(await listDefinitionsService(ctx, query));
}, { csrf: false });

export const POST = withAuth(async ({ req, ctx }) => {
  const input = reportDefinitionCreateSchema.parse(await req.json().catch(() => { throw new ValidationError('invalid_json'); }));
  return json(await createDefinitionService(ctx, input), 201);
});
