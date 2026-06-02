import { z } from 'zod';
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ForbiddenError, NotFoundError, ValidationError } from '@/server/http/errors';
import { prisma } from '@/server/prisma';
import { scheduleSubscription, unscheduleSubscription } from '@/server/reports/scheduler/cron';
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

  const sub = await prisma.reportSubscription.findUnique({ where: { id } });
  if (!sub) throw new NotFoundError('subscription_not_found');
  if (sub.userId !== claims.sub) throw new ForbiddenError('not_owner');

  let body: z.infer<typeof patchSchema>;
  try {
    body = patchSchema.parse(await req.json());
  } catch (e) {
    if (e instanceof z.ZodError) throw new ValidationError({ code: 'invalid_body', issues: e.issues });
    throw e;
  }

  const updated = await prisma.reportSubscription.update({
    where: { id },
    data: { status: body.status },
  });

  if (body.status === 'ACTIVE') {
    await scheduleSubscription(updated);
  } else {
    await unscheduleSubscription(id);
  }

  return json(updated);
}, { csrf: true });

export const DELETE = withAuth(async ({ claims, params }) => {
  // P1-3: fine-grained ACL (report:schedule write). Seeded for role:editor.
  await requireSchedule({ userId: claims.sub, roles: claims.roles });

  const { id } = await params as { id: string };

  const sub = await prisma.reportSubscription.findUnique({ where: { id } });
  if (!sub) throw new NotFoundError('subscription_not_found');
  if (sub.userId !== claims.sub) throw new ForbiddenError('not_owner');

  await unscheduleSubscription(id);
  await prisma.reportSubscription.update({
    where: { id },
    data: { status: 'EXPIRED', expiresAt: new Date() },
  });

  return json({ ok: true });
}, { csrf: true });
