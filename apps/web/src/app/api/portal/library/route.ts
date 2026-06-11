import { z } from 'zod';
import { json } from '@/server/http/response';
import { withPortalAuth } from '@/server/http/with-portal-auth';
import {
  listBeneficiaryLibraryItems,
  listBeneficiaryFavorites,
} from '@/server/services/portal-library.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const listQuerySchema = z.object({
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(50).optional(),
  type: z.string().optional(),
  search: z.string().optional(),
  favorites: z.coerce.number().int().optional(),
});

export const GET = withPortalAuth(async ({ req, claims }) => {
  const { searchParams } = new URL(req.url);
  const query = listQuerySchema.parse({
    page: searchParams.get('page') ?? undefined,
    limit: searchParams.get('limit') ?? undefined,
    type: searchParams.get('type') ?? undefined,
    search: searchParams.get('search') ?? undefined,
    favorites: searchParams.get('favorites') ?? undefined,
  });

  if (query.favorites === 1) {
    const result = await listBeneficiaryFavorites(claims.beneficiaryId, {
      page: query.page,
      limit: query.limit,
    });
    return json(result);
  }

  const result = await listBeneficiaryLibraryItems(claims.beneficiaryId, {
    page: query.page,
    limit: query.limit,
    type: query.type,
    search: query.search,
  });
  return json(result);
}, { csrf: false });
