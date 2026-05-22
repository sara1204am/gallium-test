import { type NextRequest } from 'next/server';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { withAuth } from '@/server/http/with-auth';
import { libraryQuerySchema, libraryCreateLinkSchema } from '@/server/http/schemas/library';
import { listItems, createLinkItem } from '@/server/services/library.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth(async ({ req, ctx, claims }) => {
  const sp = req.nextUrl.searchParams;
  const query = libraryQuerySchema.parse({
    cursor: sp.get('cursor') ?? undefined,
    limit: sp.get('limit') ?? undefined,
    search: sp.get('search') ?? undefined,
    q: sp.get('q') ?? undefined,
    type: sp.get('type') ?? undefined,
    status: sp.get('status') ?? undefined,
    types: sp.get('types') ?? undefined,
    statuses: sp.get('statuses') ?? undefined,
    scanStatus: sp.get('scanStatus') ?? undefined,
    categoryCt: sp.get('categoryCt') ?? undefined,
    officeId: sp.get('officeId') ?? undefined,
  });

  const result = await listItems(ctx, claims.roles, query);
  return json(result);
}, { csrf: false });

export const POST = withAuth(async ({ req, ctx, claims }) => {
  const raw = await req.json().catch(() => { throw new ValidationError('invalid_json'); });
  const input = libraryCreateLinkSchema.parse(raw);

  const item = await createLinkItem(ctx, claims.roles, claims.sub, input);
  return json(item, 201);
});
