import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { engagementCreateSchema } from '@/server/http/schemas/case';
import { listEngagementsService, subscribeEngagementService } from '@/server/services/engagement.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth<{ id: string }>(async ({ ctx, params }) =>
  json({ rows: await listEngagementsService(ctx, params.id) }),
);

export const POST = withAuth<{ id: string }>(async ({ req, ctx, params }) => {
  const raw = await req.json().catch(() => {
    throw new ValidationError('invalid_json');
  });
  const input = engagementCreateSchema.parse(raw);
  return json(await subscribeEngagementService(ctx, params.id, input), 201);
});
