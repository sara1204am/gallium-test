// /api/reports/assets/[key]
//
//   GET — serve a static report-designer image asset uploaded via
//         `POST /api/reports/assets`. Returns a 302 redirect to a short-TTL
//         presigned MinIO GET URL rather than proxying the bytes (DMS pattern).
//
// `[key]` is the MinIO object key, URL-encoded by the client (`resolveAssetUrl`
// in `report-designer/elements/asset-url.ts`). It is decoded server-side and
// constrained to the `reports/assets/` prefix so this route can never presign
// an arbitrary bucket object.
//
// Auth: withAuth.

import { NextResponse } from 'next/server';
import { withAuth } from '@/server/http/with-auth';
import { NotFoundError } from '@/server/http/errors';
import { storage } from '@/server/storage';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** The only key prefix this route is allowed to serve. */
const ASSET_PREFIX = 'reports/assets/';

export const GET = withAuth<{ key: string }>(async ({ params }) => {
  const key = decodeURIComponent(params.key);

  // Constrain to the report-assets prefix — without this an authenticated
  // user could coax a presigned URL for any object in the bucket.
  if (!key.startsWith(ASSET_PREFIX) || key.includes('..')) {
    throw new NotFoundError('asset_not_found');
  }

  const exists = await storage.exists(key);
  if (!exists) throw new NotFoundError('asset_not_found');

  const presigned = await storage.presign(key, 'get', 60);
  return NextResponse.redirect(presigned, { status: 302 });
}, { csrf: false });
