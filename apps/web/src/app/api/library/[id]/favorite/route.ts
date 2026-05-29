import { json } from '@/server/http/response';
import { withAuth } from '@/server/http/with-auth';
import { toggleFavorite } from '@/server/services/library.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth<{ id: string }>(async ({ ctx, claims, params }) => {
  return json(await toggleFavorite(ctx, claims.roles, params.id, true));
});

export const DELETE = withAuth<{ id: string }>(async ({ ctx, claims, params }) => {
  return json(await toggleFavorite(ctx, claims.roles, params.id, false));
});
