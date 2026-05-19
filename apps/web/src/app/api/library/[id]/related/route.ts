import { json } from '@/server/http/response';
import { withAuth } from '@/server/http/with-auth';
import { getRelatedItems } from '@/server/services/library-ask.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth<{ id: string }>(async ({ ctx, claims, params }) => {
  const items = await getRelatedItems(ctx, claims.roles, params.id);
  return json({ items });
}, { csrf: false });
