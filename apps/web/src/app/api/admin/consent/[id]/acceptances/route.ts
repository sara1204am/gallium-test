import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { acceptanceListQuerySchema } from '@/server/http/schemas/consent';
import { listAcceptancesService } from '@/server/services/consent.service';

export const GET = withAuth<{ id: string }>(async ({ req, ctx, params }) => {
  const { id } = params;
  const { searchParams } = new URL(req.url);
  const query = acceptanceListQuerySchema.safeParse(Object.fromEntries(searchParams));
  if (!query.success) return json({ rows: [], nextCursor: null });
  return json(await listAcceptancesService(ctx, id, query.data));
});
