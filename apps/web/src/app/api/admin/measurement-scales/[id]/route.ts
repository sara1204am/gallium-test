import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { getScaleService } from '@/server/services/outcome.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth<{ id: string }>(async ({ ctx, params }) =>
  json(await getScaleService(ctx, params.id)),
);
