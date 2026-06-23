import { z } from 'zod';
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { findSimilarService } from '@/server/services/activity-event.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const findSimilarQuerySchema = z
  .object({
    activityId: z.string().min(1).max(50),
    eventDate: z.string().datetime(),
    hours: z.coerce.number().min(0).max(9999),
  })
  .strict();

export const GET = withAuth<{ id: string }>(async ({ req, ctx, params }) => {
  const raw = Object.fromEntries(new URL(req.url).searchParams.entries());
  const parsed = findSimilarQuerySchema.safeParse(raw);
  if (!parsed.success) throw new ValidationError(parsed.error.flatten());

  const { activityId, eventDate, hours } = parsed.data;
  const rows = await findSimilarService(ctx, params.id, activityId, new Date(eventDate), hours);
  return json({ rows });
});
