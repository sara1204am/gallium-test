/**
 * GET  /api/translations/shared/groups — list all shared groups (no members).
 * POST /api/translations/shared/groups — create a new group.
 */
import { withAuth } from '@/server/http/with-auth';
import { json, error } from '@/server/http/response';
import { SharedService } from '@/server/services/translations/shared.service';
import { CreateGroupBody } from '@/server/http/schemas/translations';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth(
  async ({ ctx }) => {
    const groups = await new SharedService(ctx).listGroups();
    return json({
      groups: groups.map((g) => ({
        id: g.id,
        name: g.name,
        description: g.description,
        keyCount: g.keys.length,
      })),
    });
  },
  { roles: ['admin', 'developer'] },
);

export const POST = withAuth(
  async ({ req, ctx }) => {
    const body = (await req.json().catch(() => null)) as unknown;
    const parsed = CreateGroupBody.safeParse(body);
    if (!parsed.success) return error(400, 'invalid_body', parsed.error.flatten());
    const created = await new SharedService(ctx).createGroup(parsed.data);
    return json(created, 201);
  },
  { roles: ['admin', 'developer'] },
);
