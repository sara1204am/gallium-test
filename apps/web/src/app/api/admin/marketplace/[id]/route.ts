// GET /api/admin/marketplace/[id] — single listing detail.
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { getListing } from '@/server/services/marketplace.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth<{ id: string }>(async ({ ctx, claims, params }) => {
  return json(await getListing(ctx, claims.roles, params.id));
}, { csrf: false });
