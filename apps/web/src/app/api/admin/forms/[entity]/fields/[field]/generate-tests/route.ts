// POST /api/admin/forms/[entity]/fields/[field]/generate-tests
// AI generates test cases for a field's validation rules.
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { generateTestsSchema } from '@/server/http/schemas/form-builder';
import { generateFieldTests } from '@/server/services/form-builder.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth<{ entity: string; field: string }>(async ({ req, ctx, claims, params }) => {
  const raw = await req.json().catch(() => ({}));
  const input = generateTestsSchema.parse(raw);
  const result = await generateFieldTests(ctx, claims.roles, params.entity, params.field, input);
  return json(result);
});
