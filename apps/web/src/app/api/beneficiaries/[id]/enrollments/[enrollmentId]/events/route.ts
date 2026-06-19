import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { listEventsByEnrollmentService } from '@/server/services/activity-event.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth<{ id: string; enrollmentId: string }>(async ({ ctx, params }) =>
  json({ rows: await listEventsByEnrollmentService(ctx, params.id, params.enrollmentId) }),
);
