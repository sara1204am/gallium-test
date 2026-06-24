import { json } from '@/server/http/response';
import { withAuth } from '@/server/http/with-auth';
import { enqueueParse } from '@/server/services/dms.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Queue a document for text extraction. All authorization (dms:* write +
// office-scope), the AV gate, and idempotency live in the service — the route
// must never touch Prisma directly (server-layer.md).
export const POST = withAuth<{ id: string }>(async ({ ctx, claims, params }) => {
  const result = await enqueueParse(ctx, claims.roles, claims.sub, params.id);
  return json(result);
});
