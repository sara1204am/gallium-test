/**
 * GET    /api/form-engine/files/[fileId]  — redirect to a short-TTL presigned GET URL
 * DELETE /api/form-engine/files/[fileId]  — delete the object from MinIO
 *
 * `fileId` is the MinIO object key returned by POST /files (URL-encoded in the
 * path segment; decoded server-side). GET redirects (302) to a 60 s presigned
 * URL rather than proxying bytes through the Next.js process.
 *
 * Casbin: form-engine / read (GET), form-engine / author (DELETE).
 */

import { NextResponse } from 'next/server';
import { json } from '@/server/http/response';
import { NotFoundError } from '@/server/http/errors';
import { withAuth } from '@/server/http/with-auth';
import { storage } from '@/server/storage';
import { enforceFe } from '../../_helpers/fe-auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type Params = { fileId: string };

export const GET = withAuth<Params>(async ({ claims, params }) => {
  await enforceFe(claims.roles, 'read');
  const key = decodeURIComponent(params.fileId);

  const exists = await storage.exists(key);
  if (!exists) throw new NotFoundError('file_not_found');

  const presigned = await storage.presign(key, 'get', 60);
  return NextResponse.redirect(presigned, { status: 302 });
}, { csrf: false });

export const DELETE = withAuth<Params>(async ({ claims, ctx, params }) => {
  await enforceFe(claims.roles, 'author');
  const key = decodeURIComponent(params.fileId);

  // Best-effort: deleting a non-existent key is not an error.
  await storage.delete(key);
  ctx.logger.info({ key }, 'form-engine: file deleted from MinIO');
  return json({ ok: true });
});
