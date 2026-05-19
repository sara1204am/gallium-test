import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { detectDuplicatesService } from '@/server/services/address-book.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth<{ id: string }>(async ({ req, ctx, claims, params }) => {
  const { id } = params;
  const officeId = req.nextUrl.searchParams.get('officeId') ?? undefined;
  const duplicates = await detectDuplicatesService(ctx, claims.roles, id, officeId);
  return json(duplicates);
});
