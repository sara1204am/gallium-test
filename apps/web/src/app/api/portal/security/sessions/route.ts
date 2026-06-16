// AUTH-005: beneficiary self-service session list.
// Scoped by the verified JWT (`claims.beneficiaryId`); the body never
// carries a beneficiaryId (the cross-tenant guard from with-portal-auth).
import { json, error } from '@/server/http/response';
import { withPortalAuth } from '@/server/http/with-portal-auth';
import { z } from 'zod';
import { listOwnSessionsService } from '@/server/services/session.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const querySchema = z.object({
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(50),
});

export const GET = withPortalAuth(
  async ({ req, ctx, claims }) => {
    const { searchParams } = new URL(req.url);
    const query = querySchema.safeParse(Object.fromEntries(searchParams));
    if (!query.success) return error(400, 'invalid', query.error.flatten());
    const result = await listOwnSessionsService(ctx, claims.beneficiaryId, query.data);
    return json(result);
  },
  { csrf: false },
);
