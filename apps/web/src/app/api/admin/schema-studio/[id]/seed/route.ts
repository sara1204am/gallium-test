// POST /api/admin/schema-studio/[id]/seed — AI seed-row generator.
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { seedRowsSchema } from '@/server/http/schemas/schema-studio';
import { suggestSeedRows } from '@/server/services/schema-studio.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth<{ id: string }>(async ({ req, ctx, claims, params }) => {
  const raw = await req.json().catch(() => { throw new ValidationError('invalid_json'); });
  const input = seedRowsSchema.parse(raw);
  return json(await suggestSeedRows(ctx, claims.roles, params.id, input));
});
