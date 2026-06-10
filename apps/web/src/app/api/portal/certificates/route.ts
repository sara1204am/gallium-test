import { z } from 'zod';
import { json } from '@/server/http/response';
import { withPortalAuth } from '@/server/http/with-portal-auth';
import { listBeneficiaryCertificates } from '@/server/services/portal-certificates.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const listQuerySchema = z.object({
  page: z.coerce.number().int().min(1).optional(),
  limit: z.coerce.number().int().min(1).max(50).optional(),
});

export const GET = withPortalAuth(async ({ req, claims }) => {
  const { searchParams } = new URL(req.url);
  const query = listQuerySchema.parse({
    page: searchParams.get('page') ?? undefined,
    limit: searchParams.get('limit') ?? undefined,
  });

  const result = await listBeneficiaryCertificates(claims.beneficiaryId, query);
  return json(result);
}, { csrf: false });
