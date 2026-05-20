import { z } from 'zod';
import { withAuth } from '@/server/http/with-auth';
import { json, error } from '@/server/http/response';
import { bulkSoftDelete } from '@/server/services/dms.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const bulkSchema = z
  .object({
    action: z.literal('delete'),
    ids: z.array(z.string().min(1).max(50)).min(1).max(50),
  })
  .strict();

export const POST = withAuth(async ({ req, ctx, claims }) => {
  const body = await req.json().catch(() => null);
  const parsed = bulkSchema.safeParse(body);
  if (!parsed.success) return error(400, 'invalid', parsed.error.flatten());

  const result = await bulkSoftDelete(ctx, claims.roles, parsed.data.ids);
  return json(result);
});
