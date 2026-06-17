import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { linkReorderSchema } from '@/server/http/schemas/organization';
import { reorderRequiredDocsService } from '@/server/services/required-doc.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const PUT = withAuth<{ id: string }>(async ({ req, ctx }) => {
  const raw = await req.json().catch(() => {
    throw new ValidationError('invalid_json');
  });
  const { items } = linkReorderSchema.parse(raw);
  await reorderRequiredDocsService(ctx, 'service', items);
  return json({ ok: true, count: items.length });
});
