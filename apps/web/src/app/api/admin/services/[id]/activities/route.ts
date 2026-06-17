import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { linkAttachSchema } from '@/server/http/schemas/organization';
import { attachServiceActivityService, listServiceActivitiesService } from '@/server/services/org-link.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth<{ id: string }>(async ({ ctx, params }) =>
  json(await listServiceActivitiesService(ctx, params.id)),
);

export const POST = withAuth<{ id: string }>(async ({ req, ctx, params }) => {
  const raw = await req.json().catch(() => {
    throw new ValidationError('invalid_json');
  });
  const { targetId } = linkAttachSchema.parse(raw);
  return json(await attachServiceActivityService(ctx, params.id, targetId), 201);
});
