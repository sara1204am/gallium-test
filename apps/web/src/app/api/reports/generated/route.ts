import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { z } from 'zod';
import { listGeneratedReports } from '@/server/services/report-history.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const querySchema = z.object({
  templateId: z.string().optional(),
  status: z.enum(['pending', 'processing', 'done', 'failed']).optional(),
  engine: z.enum(['frontend', 'backend', 'auto']).optional(),
  dateFrom: z.coerce.date().optional(),
  dateTo: z.coerce.date().optional(),
  cursor: z.string().optional(),
  limit: z.coerce.number().int().min(1).max(100).default(25),
});

export const GET = withAuth(async ({ req, claims }) => {
  const url = new URL(req.url);
  const params = querySchema.parse(Object.fromEntries(url.searchParams));
  const data = await listGeneratedReports({ userId: claims.sub, ...params });
  return json(data);
}, { csrf: false });
