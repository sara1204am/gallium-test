// /api/admin/standalone-forms — list (GET) + create from an existing published
// form (POST). AI "create from description" is Phase 8 (see service seam).
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { createStandaloneSchema } from '@/server/http/schemas/standalone-forms';
import {
  createStandalone,
  listPublishableForms,
  listStandalones,
} from '@/server/services/standalone-forms.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth(async ({ ctx, claims }) => {
  const [standalones, forms] = await Promise.all([
    listStandalones(ctx, claims.roles),
    listPublishableForms(ctx, claims.roles),
  ]);
  return json({ standalones, forms });
});

export const POST = withAuth(async ({ req, ctx, claims }) => {
  const raw = await req.json().catch(() => {
    throw new ValidationError('invalid_json');
  });
  const input = createStandaloneSchema.parse(raw);
  const result = await createStandalone(ctx, claims.roles, input);
  return json(result, 201);
});
