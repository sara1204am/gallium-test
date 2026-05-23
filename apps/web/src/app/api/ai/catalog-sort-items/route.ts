import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { catalogSortItemsSchema } from '@/server/http/schemas/catalog';
import { catalogSortItems } from '@/server/services/catalog-ai.service';
import { getCatalogService, listItemsService } from '@/server/services/catalog.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth(async ({ req, ctx }) => {
  const raw = await req.json().catch(() => { throw new ValidationError('invalid_json'); });
  const input = catalogSortItemsSchema.parse(raw);

  const catalog = await getCatalogService(ctx, input.catalogId);
  const items = await listItemsService(ctx, input.catalogId, {});

  const orderedIds = await catalogSortItems(ctx, {
    catalogName: catalog.name ?? catalog.code,
    catalogDescription: catalog.description,
    items: items.map((i) => ({ id: i.id, code: i.code, label: i.label ?? i.code })),
    hint: input.hint,
  });

  return json({ orderedIds });
});
