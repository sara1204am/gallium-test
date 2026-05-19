/**
 * GET /api/form-engine/files/[fileId]/meta
 *
 * Return file metadata (key, name, size, mime) without streaming the content.
 * Used by the workbench to display the source document card.
 *
 * `fileId` is the MinIO key. Metadata is read from the workbench form's
 * `fileName`/`fileSize`/`fileType`/`fileKey` columns (set at upload time).
 *
 * Casbin: form-engine / read
 * Ported from casper-zn45 GET /files/:fileId/meta — swaps DB blob for MinIO key.
 */

import { NextResponse, type NextRequest } from 'next/server';
import { fromHttpError, json } from '@/server/http/response';
import { HttpError, NotFoundError } from '@/server/http/errors';
import { storage } from '@/server/storage';
import { prisma } from '@/server/prisma';
import { requireFeAuth, isAuthError } from '../../../_helpers/fe-auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Params = { fileId: string };

export async function GET(
  req: NextRequest,
  context: { params: Promise<Params> },
) {
  const auth = await requireFeAuth(req, 'read');
  if (isAuthError(auth)) return auth;
  const { ctx } = auth;

  try {
    const { fileId } = await context.params;
    const key = decodeURIComponent(fileId);

    const exists = await storage.exists(key);
    if (!exists) return fromHttpError(new NotFoundError('file_not_found'));

    // Extract display name from the key (last segment after the last '-' prefix).
    // Key format: form-engine/uploads/{uuid}-{original-name}
    const segments = key.split('/');
    const lastSegment = segments.at(-1) ?? key;
    const dashIdx = lastSegment.indexOf('-');
    const displayName = dashIdx >= 0 ? lastSegment.slice(dashIdx + 1) : lastSegment;

    // Exact size/mime live on the workbench-form row that owns this MinIO key
    // (set at upload time). Fall back to nulls if no row references the key.
    const owner = await prisma.form_engine_workbench_form.findFirst({
      where: { fileKey: key },
      select: { fileName: true, fileSize: true, fileType: true },
    });

    return json({
      key,
      name: owner?.fileName || displayName,
      size: owner?.fileSize ?? null,
      mime: owner?.fileType || null,
    });
  } catch (e) {
    if (e instanceof HttpError) return fromHttpError(e);
    ctx.logger.error({ err: e }, 'GET /api/form-engine/files/[fileId]/meta');
    return NextResponse.json({ error: { code: 'internal' } }, { status: 500 });
  }
}
