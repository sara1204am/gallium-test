import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { listAvailableCentersService } from '@/server/services/center-catalog.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth<{ id: string }>(async ({ ctx, params }) =>
  json({ rows: await listAvailableCentersService(ctx, params.id) }),
);
