import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { listBeneficiaryHistory } from '@/server/services/beneficiary-history.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Consolidated audit timeline (H1): the beneficiary's own trail UNIONed with its
// notes / documents / alerts / form-assignment trails, office-scoped + actor-
// resolved by the service. Auth + office-scope enforced inside the service.
export const GET = withAuth<{ id: string }>(async ({ req, ctx, params }) => {
  const { searchParams } = new URL(req.url);
  const limit = Number(searchParams.get('limit') ?? 30);
  const cursor = searchParams.get('cursor') ?? undefined;

  const page = await listBeneficiaryHistory(ctx, params.id, { cursor, limit });
  return json(page);
});
