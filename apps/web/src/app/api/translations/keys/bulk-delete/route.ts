/**
 * POST /api/translations/keys/bulk-delete — body: { ids: string[] }
 */
import { withAuth } from '@/server/http/with-auth';
import { json, error } from '@/server/http/response';
import { KeysService } from '@/server/services/translations/keys.service';
import { BulkDeleteBody } from '@/server/http/schemas/translations';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth(
  async ({ req, ctx }) => {
    const body = (await req.json().catch(() => null)) as unknown;
    const parsed = BulkDeleteBody.safeParse(body);
    if (!parsed.success) return error(400, 'invalid_body', parsed.error.flatten());
    const result = await new KeysService(ctx).bulkDelete(parsed.data.ids);
    return json(result);
  },
  { roles: ['admin', 'developer'] },
);
