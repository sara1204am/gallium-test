import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { docTypeUpdateSchema } from '@/server/http/schemas/docs-hours';
import { deleteDocTypeService, updateDocTypeService } from '@/server/services/doc-type.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const PUT = withAuth<{ id: string }>(async ({ req, ctx, params }) => {
  const raw = await req.json().catch(() => {
    throw new ValidationError('invalid_json');
  });
  const input = docTypeUpdateSchema.parse(raw);
  return json(await updateDocTypeService(ctx, params.id, input));
});

export const DELETE = withAuth<{ id: string }>(async ({ ctx, params }) => {
  await deleteDocTypeService(ctx, params.id);
  return json({ ok: true });
});
