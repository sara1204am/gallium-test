/**
 * GET /api/form-engine/files/[fileId]/meta
 *
 * Return file metadata (key, name, size, mime) without streaming content. Used
 * by the Workbench to render the source-document card. `fileId` is the MinIO
 * key; exact size/mime come from the workbench-form row that owns the key, with
 * the display name falling back to the key's trailing segment.
 *
 * Casbin: form-engine / read.
 */

import { json } from '@/server/http/response';
import { NotFoundError } from '@/server/http/errors';
import { withAuth } from '@/server/http/with-auth';
import { storage } from '@/server/storage';
import { getUploadedFileOwner } from '@/server/services/form-engine/authoring.service';
import { enforceFe } from '../../../_helpers/fe-auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Params = { fileId: string };

export const GET = withAuth<Params>(async ({ claims, ctx, params }) => {
  await enforceFe(claims.roles, 'read');
  const key = decodeURIComponent(params.fileId);

  const exists = await storage.exists(key);
  if (!exists) throw new NotFoundError('file_not_found');

  // Extract a display name from the key. Format: form-engine/uploads/{uuid}-{name}
  const lastSegment = key.split('/').at(-1) ?? key;
  const dashIdx = lastSegment.indexOf('-');
  const displayName = dashIdx >= 0 ? lastSegment.slice(dashIdx + 1) : lastSegment;

  const owner = await getUploadedFileOwner(ctx, key);

  return json({
    key,
    name: owner?.fileName || displayName,
    size: owner?.fileSize ?? null,
    mime: owner?.fileType || null,
  });
}, { csrf: false });
