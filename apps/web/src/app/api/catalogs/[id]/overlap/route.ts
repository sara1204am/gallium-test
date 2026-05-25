import { json } from '@/server/http/response';
import { withAuth } from '@/server/http/with-auth';
import { getCatalogOverlapService } from '@/server/services/catalog.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth<{ id: string }>(async ({ ctx, params }) => {
  const rows = await getCatalogOverlapService(ctx, params.id);
  return json(rows);
}, { csrf: false });
