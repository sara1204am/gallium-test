/**
 * GET    /api/translations/glossary/[id] — read entry.
 * PATCH  /api/translations/glossary/[id] — update (partial).
 * DELETE /api/translations/glossary/[id] — remove.
 */
import { withAuth } from '@/server/http/with-auth';
import { json, error } from '@/server/http/response';
import { GlossaryService } from '@/server/services/translations/glossary.service';
import { UpdateGlossaryEntryBody } from '@/server/http/schemas/translations';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth<{ id: string }>(
  async ({ ctx, params }) => {
    const entry = await new GlossaryService(ctx).get(params.id);
    return json(entry);
  },
  { roles: ['admin', 'developer'], csrf: false },
);

export const PATCH = withAuth<{ id: string }>(
  async ({ req, ctx, params }) => {
    const body = (await req.json().catch(() => null)) as unknown;
    const parsed = UpdateGlossaryEntryBody.safeParse(body);
    if (!parsed.success) return error(400, 'invalid_body', parsed.error.flatten());
    const updated = await new GlossaryService(ctx).update(params.id, parsed.data);
    return json(updated);
  },
  { roles: ['admin', 'developer'] },
);

export const DELETE = withAuth<{ id: string }>(
  async ({ ctx, params }) => {
    await new GlossaryService(ctx).delete(params.id);
    return json({ ok: true });
  },
  { roles: ['admin', 'developer'] },
);
