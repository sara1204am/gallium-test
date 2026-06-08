/**
 * PATCH  /api/translations/shared/groups/[id] — rename / update description.
 * DELETE /api/translations/shared/groups/[id] — drop the group, keys detach.
 */
import { withAuth } from '@/server/http/with-auth';
import { json, error } from '@/server/http/response';
import { SharedService } from '@/server/services/translations/shared.service';
import { PatchGroupBody } from '@/server/http/schemas/translations';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

interface Params {
  id: string;
}

export const PATCH = withAuth<Params>(
  async ({ req, ctx, params }) => {
    const body = (await req.json().catch(() => null)) as unknown;
    const parsed = PatchGroupBody.safeParse(body);
    if (!parsed.success) return error(400, 'invalid_body', parsed.error.flatten());
    const updated = await new SharedService(ctx).updateGroup(params.id, parsed.data);
    return json(updated);
  },
  { roles: ['admin', 'developer'] },
);

export const DELETE = withAuth<Params>(
  async ({ ctx, params }) => {
    await new SharedService(ctx).deleteGroup(params.id);
    return json({ ok: true });
  },
  { roles: ['admin', 'developer'] },
);
