import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { linkToggleSchema } from '@/server/http/schemas/organization';
import { toggleRequiredDocService } from '@/server/services/required-doc.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const PATCH = withAuth<{ id: string; linkId: string }>(async ({ req, ctx, params }) => {
  const raw = await req.json().catch(() => {
    throw new ValidationError('invalid_json');
  });
  const { enabled } = linkToggleSchema.parse(raw);
  return json(await toggleRequiredDocService(ctx, 'service', params.linkId, enabled));
});

export const DELETE = withAuth<{ id: string; linkId: string }>(async ({ ctx, params }) => {
  await toggleRequiredDocService(ctx, 'service', params.linkId, false);
  return json({ ok: true });
});
