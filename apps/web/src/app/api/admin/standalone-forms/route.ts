// /api/admin/standalone-forms — list (GET) + create from NL (POST).
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { createStandaloneSchema } from '@/server/http/schemas/standalone-forms';
import { createFromDescription, listStandalones } from '@/server/services/standalone-forms.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth(async ({ ctx, claims }) => {
  return json({ standalones: await listStandalones(ctx, claims.roles) });
});

export const POST = withAuth(async ({ req, ctx, claims }) => {
  const raw = await req.json().catch(() => { throw new ValidationError('invalid_json'); });
  const input = createStandaloneSchema.parse(raw);
  const result = await createFromDescription(ctx, claims.roles, input);
  return json(result, 201);
});
