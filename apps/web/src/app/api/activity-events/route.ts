// GET /api/activity-events
//
// Returns the calling user's own activity events across all beneficiaries.
// The `specialistId` query parameter is accepted but intentionally ignored —
// the endpoint always scopes to ctx.user.id to prevent leaking another user's events.
//
// Optional: `limit` (number, max 500, default 200).
import { z } from 'zod';
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { listEventsBySpecialistService } from '@/server/services/activity-event.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const querySchema = z
  .object({
    // specialistId is accepted but ignored (always scoped to ctx.user.id)
    specialistId: z.string().max(50).optional(),
    limit: z.coerce.number().int().min(1).max(500).optional(),
  })
  .strict();

export const GET = withAuth(async ({ req, ctx }) => {
  const raw = Object.fromEntries(new URL(req.url).searchParams.entries());
  const parsed = querySchema.safeParse(raw);
  if (!parsed.success) throw new ValidationError(parsed.error.flatten());

  const rows = await listEventsBySpecialistService(ctx, { limit: parsed.data.limit });
  return json({ rows });
});
