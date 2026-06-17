import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { enrollmentCreateSchema } from '@/server/http/schemas/case';
import { enrollService, listEnrollmentsService } from '@/server/services/center-enrollment.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth<{ id: string }>(async ({ ctx, params }) =>
  json({ rows: await listEnrollmentsService(ctx, params.id) }),
);

export const POST = withAuth<{ id: string }>(async ({ req, ctx, params }) => {
  const raw = await req.json().catch(() => {
    throw new ValidationError('invalid_json');
  });
  const input = enrollmentCreateSchema.parse(raw);
  return json(await enrollService(ctx, params.id, input), 201);
});
