import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { safeGetMessages } from '@/server/reports/locale-messages';
import { redis } from '@/server/redis';
import { consumeRateLimit } from '@/server/http/rate-limit';
import { startBroadcastRun } from '@/server/services/report-broadcasting.service';
import { requireBroadcast } from '@/server/services/report-acl.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth(async ({ claims, params }) => {
  // P1-3: fine-grained ACL (report:broadcast write). Seeded for role:admin.
  await requireBroadcast({ userId: claims.sub, roles: claims.roles });

  await consumeRateLimit(redis, { name: 'report-broadcasting-start', points: 5, duration: 3600 }, claims.sub);

  const { id } = await params as { id: string };

  // Option (c): localize authored labels to the broadcast creator's locale (the
  // catalog next-intl resolved for this request from their cookie/Accept-Language).
  await startBroadcastRun(id, await safeGetMessages());

  return json({ ok: true, broadcastId: id });
}, { csrf: true });
