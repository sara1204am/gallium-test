import { z } from 'zod';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { withAuth } from '@/server/http/with-auth';
import { listResponses, submit } from '@/server/services/form.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const submitSchema = z.object({ values: z.record(z.string(), z.unknown()) }).strict();

export const POST = withAuth<{ id: string }>(async ({ req, ctx, claims, params }) => {
  const { id } = params;
  const raw = await req.json().catch(() => { throw new ValidationError('invalid_json'); });
  const input = submitSchema.parse(raw);
  return json(await submit(ctx, claims.sub, id, input.values));
});

export const GET = withAuth<{ id: string }>(async ({ req, ctx, claims, params }) => {
  const { id } = params;
  const search = req.nextUrl.searchParams;
  const limit = Math.min(100, Math.max(1, Number(search.get('limit') ?? 25)));
  const offset = Math.max(0, Number(search.get('offset') ?? 0));
  return json(await listResponses(ctx, claims.roles, id, { limit, offset }));
});
