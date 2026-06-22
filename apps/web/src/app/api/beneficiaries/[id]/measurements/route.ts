import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { measurementListQuerySchema } from '@/server/http/schemas/outcome';
import { listMeasurementsForBeneficiary } from '@/server/services/outcome.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth<{ id: string }>(async ({ req, ctx, params }) => {
  const query = measurementListQuerySchema.parse(Object.fromEntries(req.nextUrl.searchParams));
  const rows = await listMeasurementsForBeneficiary(ctx, params.id, {
    indicatorId: query.indicatorId,
  });
  return json({ rows });
});
