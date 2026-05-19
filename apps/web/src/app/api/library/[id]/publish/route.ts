import { json } from '@/server/http/response';
import { withAuth } from '@/server/http/with-auth';
import { publishItem } from '@/server/services/library.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth<{ id: string }>(async ({ ctx, claims, params }) => {
  await publishItem(ctx, claims.roles, params.id);
  return json({ ok: true });
});
