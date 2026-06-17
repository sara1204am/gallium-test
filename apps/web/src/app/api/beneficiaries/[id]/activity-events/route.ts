import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { activityEventCreateSchema } from '@/server/http/schemas/docs-hours';
import { listEventsByBeneficiaryService, logEventService } from '@/server/services/activity-event.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth<{ id: string }>(async ({ ctx, params }) =>
  json({ rows: await listEventsByBeneficiaryService(ctx, params.id) }),
);

export const POST = withAuth<{ id: string }>(async ({ req, ctx, params }) => {
  const raw = await req.json().catch(() => {
    throw new ValidationError('invalid_json');
  });
  const input = activityEventCreateSchema.parse(raw);
  return json(await logEventService(ctx, params.id, input), 201);
});
