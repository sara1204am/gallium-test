import { z } from 'zod';
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { setSubscriptionStatus, deleteSubscription } from '@/server/services/report-subscription.service';
import { requireSchedule } from '@/server/services/report-acl.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const patchSchema = z.object({
  status: z.enum(['ACTIVE', 'PAUSED']),
}).strict();

export const PATCH = withAuth(async ({ req, claims, params }) => {
  // P1-3: fine-grained ACL (report:schedule write). Seeded for role:editor.
  await requireSchedule({ userId: claims.sub, roles: claims.roles });

  const { id } = await params as { id: string };

  let body: z.infer<typeof patchSchema>;
  try {
    body = patchSchema.parse(await req.json());
  } catch (e) {
    if (e instanceof z.ZodError) throw new ValidationError({ code: 'invalid_body', issues: e.issues });
    throw e;
  }

  const updated = await setSubscriptionStatus(id, claims.sub, body.status);
  return json(updated);
}, { csrf: true });

export const DELETE = withAuth(async ({ claims, params }) => {
  // P1-3: fine-grained ACL (report:schedule write). Seeded for role:editor.
  await requireSchedule({ userId: claims.sub, roles: claims.roles });

  const { id } = await params as { id: string };

  await deleteSubscription(id, claims.sub);
  return json({ ok: true });
}, { csrf: true });
