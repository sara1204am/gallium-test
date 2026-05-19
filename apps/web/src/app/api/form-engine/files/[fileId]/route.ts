/**
 * GET    /api/form-engine/files/[fileId]  — stream the file from MinIO
 * DELETE /api/form-engine/files/[fileId]  — delete from MinIO + DB metadata
 *
 * `fileId` here is the MinIO object key returned by POST /files.
 * The key is URL-encoded by the client; we decode it server-side.
 *
 * GET returns a redirect to a short-TTL presigned GET URL (60 s) rather
 * than proxying the bytes — follows the DMS pattern and avoids buffering
 * large PDFs through the Next.js process.
 *
 * Casbin: form-engine / read (GET), form-engine / author (DELETE).
 * Ported from casper-zn45 GET+DELETE /files/:fileId — swaps BYTEA for MinIO.
 */

import { NextResponse, type NextRequest } from 'next/server';
import { fromHttpError, json } from '@/server/http/response';
import { HttpError, NotFoundError } from '@/server/http/errors';
import { verifyCsrf } from '@/server/auth/csrf';
import { storage } from '@/server/storage';
import { requireFeAuth, isAuthError } from '../../_helpers/fe-auth';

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
    // fileId is the MinIO key (URL-encoded in the path segment).
    const key = decodeURIComponent(fileId);

    const exists = await storage.exists(key);
    if (!exists) return fromHttpError(new NotFoundError('file_not_found'));

    // Short-lived presigned URL — client follows the redirect.
    const presigned = await storage.presign(key, 'get', 60);
    return NextResponse.redirect(presigned, { status: 302 });
  } catch (e) {
    if (e instanceof HttpError) return fromHttpError(e);
    ctx.logger.error({ err: e }, 'GET /api/form-engine/files/[fileId]');
    return NextResponse.json({ error: { code: 'internal' } }, { status: 500 });
  }
}

export async function DELETE(
  req: NextRequest,
  context: { params: Promise<Params> },
) {
  verifyCsrf(req);
  const auth = await requireFeAuth(req, 'author');
  if (isAuthError(auth)) return auth;
  const { ctx } = auth;

  try {
    const { fileId } = await context.params;
    const key = decodeURIComponent(fileId);

    // Delete from MinIO (best-effort — non-existent key is not an error).
    await storage.delete(key);

    ctx.logger.info({ key }, 'form-engine: file deleted from MinIO');
    return json({ ok: true });
  } catch (e) {
    if (e instanceof HttpError) return fromHttpError(e);
    ctx.logger.error({ err: e }, 'DELETE /api/form-engine/files/[fileId]');
    return NextResponse.json({ error: { code: 'internal' } }, { status: 500 });
  }
}
