import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { withAuth } from '@/server/http/with-auth';
import { catalogReorderTreeSchema } from '@/server/http/schemas/catalog';
import { reorderCatalogTreeService } from '@/server/services/catalog.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const PATCH = withAuth(async ({ req, ctx }) => {
  const raw = await req.json().catch(() => {
    throw new ValidationError('invalid_json');
  });
  const input = catalogReorderTreeSchema.parse(raw);
  const updated = await reorderCatalogTreeService(ctx, input.nodes);
  return json({ updated });
});
