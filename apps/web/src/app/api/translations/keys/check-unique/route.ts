/**
 * GET /api/translations/keys/check-unique?keyPath=…&code=…&excludeId=…
 *
 * Powers the real-time validation in EditPanel (debounced 300ms on input).
 * Returns `{ keyPathTaken, codeTaken }` — both default to false if the
 * corresponding query param is absent.
 */
import { withAuth } from '@/server/http/with-auth';
import { json, error } from '@/server/http/response';
import { KeysService } from '@/server/services/translations/keys.service';
import { CheckUniqueQuery } from '@/server/http/schemas/translations';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth(
  async ({ req, ctx }) => {
    const parsed = CheckUniqueQuery.safeParse(Object.fromEntries(req.nextUrl.searchParams));
    if (!parsed.success) return error(400, 'invalid_query', parsed.error.flatten());
    const result = await new KeysService(ctx).checkUnique(parsed.data);
    return json(result);
  },
  { roles: ['admin', 'developer'], csrf: false },
);
