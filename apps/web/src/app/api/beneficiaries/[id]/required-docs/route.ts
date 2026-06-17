import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { requiredDocsByBeneficiaryService } from '@/server/services/required-doc.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth<{ id: string }>(async ({ ctx, params }) =>
  json({ rows: await requiredDocsByBeneficiaryService(ctx, params.id) }),
);
