import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { commsLogCreateSchema } from '@/server/http/schemas/address-book';
import { listContactComms, addCommsLog } from '@/server/services/address-book.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth<{ id: string }>(async ({ req, ctx, claims, params }) => {
  const { id } = params;
  const sp = req.nextUrl.searchParams;
  const result = await listContactComms(ctx, claims.roles, id, {
    cursor: sp.get('cursor') ?? undefined,
    limit: sp.get('limit') ? Number(sp.get('limit')) : undefined,
  });
  return json(result);
});

export const POST = withAuth<{ id: string }>(async ({ req, ctx, claims, params }) => {
  const { id } = params;
  const raw = await req.json().catch(() => { throw new ValidationError('invalid_json'); });
  const input = commsLogCreateSchema.parse(raw);
  const entry = await addCommsLog(ctx, claims.roles, claims.sub, id, input);
  return json(entry, 201);
});
