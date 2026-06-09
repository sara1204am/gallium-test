import { z } from 'zod';
import { json } from '@/server/http/response';
import { withPortalAuth } from '@/server/http/with-portal-auth';
import { listBeneficiaryEvents } from '@/server/services/portal-calendar.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const listQuerySchema = z.object({
  from: z.coerce.date().optional(),
  to: z.coerce.date().optional(),
});

export const GET = withPortalAuth(async ({ req, claims }) => {
  const { searchParams } = new URL(req.url);
  const query = listQuerySchema.parse({
    from: searchParams.get('from') ?? undefined,
    to: searchParams.get('to') ?? undefined,
  });

  const events = await listBeneficiaryEvents(claims.beneficiaryId, {
    from: query.from,
    to: query.to,
  });
  return json(events);
}, { csrf: false });
