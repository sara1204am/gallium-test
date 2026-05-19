import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { restoreBeneficiaryService } from '@/server/services/beneficiary.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth<{ id: string }>(async ({ ctx, params }) => {
  const { id } = params;
  await restoreBeneficiaryService(ctx, id);
  return json({ ok: true });
});
