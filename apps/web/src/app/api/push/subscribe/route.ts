// POST /api/push/subscribe — persist a browser Web Push subscription for the
// authenticated user (PUSH-005). Idempotent per endpoint: re-subscribing from
// the same browser upserts the row and clears any prior revocation.
import { ValidationError } from '@/server/http/errors';
import { json } from '@/server/http/response';
import { withAuth } from '@/server/http/with-auth';
import { subscribePushSchema } from '@/server/http/schemas/push';
import { upsertSubscription } from '@/server/repositories/push-subscription.repository';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth(async ({ req, ctx, claims }) => {
  const raw = await req.json().catch(() => {
    throw new ValidationError('invalid_json');
  });
  const input = subscribePushSchema.parse(raw);

  const row = await upsertSubscription(ctx.prisma, {
    userId: claims.sub,
    endpoint: input.endpoint,
    p256dh: input.keys.p256dh,
    auth: input.keys.auth,
    userAgent: req.headers.get('user-agent')?.slice(0, 500) ?? null,
  });

  return json({ id: row.id }, 201);
});
