
import { withAuth } from '@/server/http/with-auth';
import { json, error } from '@/server/http/response';
import { KeysService } from '@/server/services/translations/keys.service';
import { ListKeysQuery, CreateKeyBody } from '@/server/http/schemas/translations';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth(
  async ({ req, ctx }) => {
    const parsed = ListKeysQuery.safeParse(Object.fromEntries(req.nextUrl.searchParams));
    if (!parsed.success) return error(400, 'invalid_query', parsed.error.flatten());
    const result = await new KeysService(ctx).list(parsed.data);
    return json(result);
  },
  { roles: ['admin', 'developer'] },
);

export const POST = withAuth(
  async ({ req, ctx }) => {
    const body = (await req.json().catch(() => null)) as unknown;
    const parsed = CreateKeyBody.safeParse(body);
    if (!parsed.success) return error(400, 'invalid_body', parsed.error.flatten());
    const created = await new KeysService(ctx).create(parsed.data);
    return json(created, 201);
  },
  { roles: ['admin', 'developer'] },
);
