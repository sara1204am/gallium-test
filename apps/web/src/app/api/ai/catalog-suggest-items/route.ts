import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError, NotFoundError } from '@/server/http/errors';
import { catalogSuggestItemsSchema } from '@/server/http/schemas/catalog';
import { catalogSuggestItems } from '@/server/services/catalog-ai.service';
import { getCatalogService, listItemsService } from '@/server/services/catalog.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth(async ({ req, ctx }) => {
  const raw = await req.json().catch(() => { throw new ValidationError('invalid_json'); });
  const input = catalogSuggestItemsSchema.parse(raw);

  const catalog = await getCatalogService(ctx, input.catalogId);
  const existing = await listItemsService(ctx, input.catalogId, {});

  let parentContext: string | null = null;
  if (input.parentItemId) {
    const parent = existing.find((i) => i.id === input.parentItemId);
    if (!parent) throw new NotFoundError('parent_item_not_found');
    parentContext = `These are children of item "${parent.code}" (${parent.label ?? parent.code}).`;
  }

  const items = await catalogSuggestItems(ctx, {
    catalogName: catalog.name ?? catalog.code,
    catalogDescription: catalog.description,
    parentContext,
    existingCodes: existing.map((i) => i.code),
    targetLocales: input.targetLocales,
    count: input.count,
  });

  return json({ items });
});
