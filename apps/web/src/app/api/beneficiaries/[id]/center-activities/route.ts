import { z } from 'zod';
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { listCenterActivitiesByCenterService } from '@/server/services/center-catalog.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const centerActivitiesQuerySchema = z
  .object({
    centerId: z.string().min(1).max(50),
  })
  .strict();

export const GET = withAuth<{ id: string }>(async ({ req, ctx, params }) => {
  const raw = Object.fromEntries(new URL(req.url).searchParams.entries());
  const parsed = centerActivitiesQuerySchema.safeParse(raw);
  if (!parsed.success) throw new ValidationError(parsed.error.flatten());

  const rows = await listCenterActivitiesByCenterService(ctx, params.id, parsed.data.centerId);
  return json({ rows });
});
