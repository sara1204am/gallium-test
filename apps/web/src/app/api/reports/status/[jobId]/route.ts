import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { getJobStatus } from '@/server/services/report-generate.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth<{ jobId: string }>(async ({ params, claims }) => {
  const { jobId } = await params;
  const status = await getJobStatus(jobId, { userId: claims.sub, roles: claims.roles });
  return json(status);
}, { csrf: false });
