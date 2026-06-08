import { withAuth } from '@/server/http/with-auth';
import { json, error } from '@/server/http/response';
import { alertBulkSchema } from '@/server/http/schemas/alert';
import { markAlertsReadService } from '@/server/services/alert.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Marks the caller's own read receipts across many alerts — auth only.
export const POST = withAuth(async ({ req, ctx, claims }) => {
  const body = await req.json().catch(() => null);
  const parsed = alertBulkSchema.safeParse(body);
  if (!parsed.success) return error(400, 'invalid', parsed.error.flatten());
  return json(await markAlertsReadService(ctx, parsed.data.ids, claims.sub));
});
