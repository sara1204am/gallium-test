/**
 * GET    /api/translations/keys/:id — fetch one (with all values + group)
 * PUT    /api/translations/keys/:id — update metadata + draft values
 * DELETE /api/translations/keys/:id — hard-delete + DELETE history row
 */
import { withAuth } from '@/server/http/with-auth';
import { json, error } from '@/server/http/response';
import { KeysService } from '@/server/services/translations/keys.service';
import { UpdateKeyBody } from '@/server/http/schemas/translations';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Params = { id: string };

export const GET = withAuth<Params>(
  async ({ ctx, params }) => {
    const row = await new KeysService(ctx).getById(params.id);
    return json(row);
  },
  { roles: ['admin', 'developer'] },
);

export const PUT = withAuth<Params>(
  async ({ req, ctx, params }) => {
    const body = (await req.json().catch(() => null)) as unknown;
    const parsed = UpdateKeyBody.safeParse(body);
    if (!parsed.success) return error(400, 'invalid_body', parsed.error.flatten());
    const updated = await new KeysService(ctx).update(params.id, parsed.data);
    return json(updated);
  },
  { roles: ['admin', 'developer'] },
);

export const DELETE = withAuth<Params>(
  async ({ ctx, params }) => {
    await new KeysService(ctx).delete(params.id);
    return json({ ok: true });
  },
  { roles: ['admin', 'developer'] },
);
