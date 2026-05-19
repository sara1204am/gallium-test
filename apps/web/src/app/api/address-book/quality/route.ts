import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { getDataQualityService } from '@/server/services/address-book.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth(async ({ req, ctx, claims }) => {
  const officeId = req.nextUrl.searchParams.get('officeId') ?? undefined;
  const quality = await getDataQualityService(ctx, claims.roles, officeId);
  return json(quality);
});
