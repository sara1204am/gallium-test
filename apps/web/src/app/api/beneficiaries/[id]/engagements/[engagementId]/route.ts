import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { engagementActionSchema } from '@/server/http/schemas/case';
import { closeEngagementService } from '@/server/services/engagement.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const PATCH = withAuth<{ id: string; engagementId: string }>(async ({ req, ctx, params }) => {
  const raw = await req.json().catch(() => {
    throw new ValidationError('invalid_json');
  });
  const body = engagementActionSchema.parse(raw);
  // action is always 'close' (literal); kept as a discriminator for future actions.
  return json(await closeEngagementService(ctx, params.id, params.engagementId, body.notes));
});
