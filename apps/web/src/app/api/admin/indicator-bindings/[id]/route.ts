import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { bindingUpdateSchema } from '@/server/http/schemas/outcome';
import {
  deleteBindingService,
  getBindingService,
  updateBindingService,
} from '@/server/services/outcome.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth<{ id: string }>(async ({ ctx, params }) =>
  json(await getBindingService(ctx, params.id)),
);

export const PUT = withAuth<{ id: string }>(async ({ req, ctx, params }) => {
  const raw = await req.json().catch(() => {
    throw new ValidationError('invalid_json');
  });
  const input = bindingUpdateSchema.parse(raw);
  return json(await updateBindingService(ctx, params.id, input));
});

export const DELETE = withAuth<{ id: string }>(async ({ ctx, params }) => {
  await deleteBindingService(ctx, params.id);
  return json({ ok: true });
});
