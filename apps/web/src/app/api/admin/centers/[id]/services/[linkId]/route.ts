import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { linkToggleSchema } from '@/server/http/schemas/organization';
import { toggleCenterServiceService } from '@/server/services/org-link.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const PATCH = withAuth<{ id: string; linkId: string }>(async ({ req, ctx, params }) => {
  const raw = await req.json().catch(() => {
    throw new ValidationError('invalid_json');
  });
  const { enabled } = linkToggleSchema.parse(raw);
  return json(await toggleCenterServiceService(ctx, params.linkId, enabled));
});

export const DELETE = withAuth<{ id: string; linkId: string }>(async ({ ctx, params }) => {
  await toggleCenterServiceService(ctx, params.linkId, false); // detach = soft-delete vía toggle off
  return json({ ok: true });
});
