/**
 * GET  /api/translations/glossary — list all glossary entries (admin).
 * POST /api/translations/glossary — create a glossary entry.
 */
import { withAuth } from '@/server/http/with-auth';
import { json, error } from '@/server/http/response';
import { GlossaryService } from '@/server/services/translations/glossary.service';
import { CreateGlossaryEntryBody } from '@/server/http/schemas/translations';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth(
  async ({ ctx }) => {
    const entries = await new GlossaryService(ctx).list();
    return json({ entries });
  },
  { roles: ['admin', 'developer'], csrf: false },
);

export const POST = withAuth(
  async ({ req, ctx }) => {
    const body = (await req.json().catch(() => null)) as unknown;
    const parsed = CreateGlossaryEntryBody.safeParse(body);
    if (!parsed.success) return error(400, 'invalid_body', parsed.error.flatten());
    const entry = await new GlossaryService(ctx).create(parsed.data);
    return json(entry, 201);
  },
  { roles: ['admin', 'developer'] },
);
