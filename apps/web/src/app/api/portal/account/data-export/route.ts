import { json } from '@/server/http/response';
import { withPortalAuth } from '@/server/http/with-portal-auth';
import { portalDataExportQueue } from '@/server/queues/portal-data-export.queue';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// POST /api/portal/account/data-export — GDPR data portability request.
// Queues a data export job; the result will appear in the beneficiary's
// notification inbox once generated (Phase 7 placeholder: notification only).
export const POST = withPortalAuth(async ({ claims }) => {
  await portalDataExportQueue.add('export', {
    beneficiaryId: claims.beneficiaryId,
  });
  return json({
    ok: true,
    message: 'Export will be available within 24 hours',
  });
});
