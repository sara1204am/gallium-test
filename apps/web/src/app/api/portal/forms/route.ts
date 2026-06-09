import { z } from 'zod';
import { json } from '@/server/http/response';
import { withPortalAuth } from '@/server/http/with-portal-auth';
import { listAssignments } from '@/server/services/portal-forms.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const querySchema = z.object({
  status: z.enum(['pending', 'submitted', 'reviewed']).optional(),
});

export const GET = withPortalAuth(async ({ req, claims }) => {
  const { searchParams } = new URL(req.url);
  const query = querySchema.parse({ status: searchParams.get('status') ?? undefined });
  const items = await listAssignments(claims.beneficiaryId, { status: query.status });
  return json({ items });
}, { csrf: false });
