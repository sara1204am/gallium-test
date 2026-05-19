import { json } from '@/server/http/response';
import { withPortalAuth } from '@/server/http/with-portal-auth';
import { findOwnDmsById } from '@/server/services/portal.service';
import { storage } from '@/server/storage/storage';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const PRESIGN_TTL_SEC = 60;

// Returns a short-TTL presigned GET URL for a DMS file owned by the
// portal session. The service refuses any id whose `(model, modelId)` is
// not `(beneficiary, claims.beneficiaryId)` — so the URL space is
// physically partitioned per portal user.
export const GET = withPortalAuth(async ({ ctx, claims, params }) => {
  const { id } = params as { id: string };
  const row = await findOwnDmsById(ctx, claims, id);
  const url = await storage.presign(row.filePath, 'get', PRESIGN_TTL_SEC);
  return json({
    id: row.id,
    fileName: row.fileName,
    fileMime: row.fileMime,
    fileSize: row.fileSize?.toString() ?? null,
    url,
    expiresInSec: PRESIGN_TTL_SEC,
  });
}, { csrf: false, otpRequired: true });
