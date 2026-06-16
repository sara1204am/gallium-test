// AUTH-005: admin "Active sessions" viewer.
// GET  — list live sessions (cursor-paginated; staff + portal).
// DELETE — admin-initiated revoke of a single family.
import { ROLES } from '@ga10/shared';
import { withAuth } from '@/server/http/with-auth';
import { json, error } from '@/server/http/response';
import {
  sessionQuerySchema,
  sessionRevokeBodySchema,
} from '@/server/http/schemas/logs';
import {
  listActiveSessionsService,
  revokeSessionService,
} from '@/server/services/session.service';
import { ValidationError } from '@/server/http/errors';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth(
  async ({ req, ctx }) => {
    const { searchParams } = new URL(req.url);
    const query = sessionQuerySchema.safeParse(Object.fromEntries(searchParams));
    if (!query.success) return error(400, 'invalid', query.error.flatten());
    return json(await listActiveSessionsService(ctx, query.data));
  },
  { csrf: false, roles: [ROLES.ADMIN, ROLES.SUPER_ADMIN] },
);

export const DELETE = withAuth(
  async ({ req, ctx }) => {
    const raw = await req.json().catch(() => {
      throw new ValidationError('invalid_json');
    });
    const input = sessionRevokeBodySchema.parse(raw);
    const result = await revokeSessionService(ctx, input.familyId, input.reason);
    return json(result);
  },
  { roles: [ROLES.ADMIN, ROLES.SUPER_ADMIN] },
);
