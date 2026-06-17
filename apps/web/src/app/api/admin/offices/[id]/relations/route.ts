import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { officeRelationsQuerySchema } from '@/server/http/schemas/office';
import { getOfficeRelationsService } from '@/server/services/office.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth<{ id: string }>(async ({ req, ctx, params }) => {
  const url = new URL(req.url);
  const { entity, cursor, limit } = officeRelationsQuerySchema.parse({
    entity: url.searchParams.get('entity'),
    cursor: url.searchParams.get('cursor') ?? undefined,
    limit: url.searchParams.get('limit') ?? undefined,
  });
  const result = await getOfficeRelationsService(ctx, params.id, entity, { cursor, limit });
  return json(result);
});
