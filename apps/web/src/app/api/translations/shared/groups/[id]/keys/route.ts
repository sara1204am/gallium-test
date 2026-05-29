/**
 * POST /api/translations/shared/groups/[id]/keys — assign keys to a group.
 *
 * Body: `{ keyIds: string[] }`. Pass an empty array to detach all members.
 * The implementation also flips `isShared = true` on every assigned key.
 */
import { z } from 'zod';
import { withAuth } from '@/server/http/with-auth';
import { json, error } from '@/server/http/response';
import { SharedService } from '@/server/services/translations/shared.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const Body = z
  .object({
    keyIds: z.array(z.string().min(1).max(50)).max(500),
  })
  .strict();

interface Params {
  id: string;
}

export const POST = withAuth<Params>(
  async ({ req, ctx, params }) => {
    const body = (await req.json().catch(() => null)) as unknown;
    const parsed = Body.safeParse(body);
    if (!parsed.success) return error(400, 'invalid_body', parsed.error.flatten());
    const result = await new SharedService(ctx).assignKeys(params.id, parsed.data.keyIds);
    return json(result);
  },
  { roles: ['admin', 'developer'] },
);
