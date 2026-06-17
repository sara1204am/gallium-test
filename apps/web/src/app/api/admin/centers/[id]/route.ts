import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { orgUpdateSchema } from '@/server/http/schemas/organization';
import { deleteCenterService, getCenterService, updateCenterService } from '@/server/services/center.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth<{ id: string }>(async ({ ctx, params }) => json(await getCenterService(ctx, params.id)));

export const PUT = withAuth<{ id: string }>(async ({ req, ctx, params }) => {
  const raw = await req.json().catch(() => {
    throw new ValidationError('invalid_json');
  });
  const input = orgUpdateSchema.parse(raw);
  return json(await updateCenterService(ctx, params.id, input));
});

export const DELETE = withAuth<{ id: string }>(async ({ ctx, params }) => {
  await deleteCenterService(ctx, params.id);
  return json({ ok: true });
});
