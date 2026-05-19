import { withAuth } from '@/server/http/with-auth';
import { json, error } from '@/server/http/response';
import { bulkBeneficiarySchema } from '@/server/http/schemas/beneficiary';
import { bulkBeneficiaryService } from '@/server/services/beneficiary.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth(async ({ req, ctx, claims }) => {
  const body = await req.json().catch(() => null);
  const parsed = bulkBeneficiarySchema.safeParse(body);
  if (!parsed.success) return error(400, 'invalid', parsed.error.flatten());

  const result = await bulkBeneficiaryService(ctx, claims.roles, parsed.data);
  return json(result);
});
