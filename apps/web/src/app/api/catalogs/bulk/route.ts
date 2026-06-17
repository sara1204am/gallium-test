import type { NextRequest } from 'next/server';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { withAuth } from '@/server/http/with-auth';
import { catalogBulkSchema } from '@/server/http/schemas/catalog';
import { bulkCatalogItemsService } from '@/server/services/catalog.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth(async ({ req, ctx }) => {
  const body = await req.json().catch(() => { throw new ValidationError('invalid_json'); });
  const input = catalogBulkSchema.parse(body);

  const results = await bulkCatalogItemsService(ctx, {
    action: input.action,
    itemIds: input.itemIds,
    catalogId: input.catalogId,
    sourceLang: input.sourceLang,
  });

  return json({ results, total: input.itemIds.length, succeeded: results.filter((r) => r.ok).length });
});
