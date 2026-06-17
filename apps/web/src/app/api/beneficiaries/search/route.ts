import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { beneficiarySearchSchema } from '@/server/http/schemas/case';
import { searchBeneficiariesService } from '@/server/services/beneficiary-search.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth(async ({ req, ctx }) => {
  const { q, limit } = beneficiarySearchSchema.parse(Object.fromEntries(req.nextUrl.searchParams));
  return json({ rows: await searchBeneficiariesService(ctx, q, limit) });
});
