// /api/reports/assets
//
//   POST — upload a static image used by a report-designer `ImageElement`
//          (`assetKey`). Accepts a `multipart/form-data` body with a single
//          `file` field, validates the image (declared MIME + magic bytes),
//          stores it in MinIO, and returns `{ key }` — the value the designer
//          writes into `ImageElement.assetKey`.
//
// The companion `GET /api/reports/assets/[key]` serves the uploaded object
// (presign + redirect). Bound image-URL columns do not use this route.
//
// Auth: withAuth. CSRF: required (mutating multipart POST).

import { randomUUID } from 'node:crypto';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { withAuth } from '@/server/http/with-auth';
import { storage } from '@/server/storage';
import { validateMagicBytes } from '@/server/scan/magic-bytes';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/**
 * Raster image MIME types accepted for a report asset. SVG is intentionally
 * excluded — it carries no magic signature (so magic-byte validation cannot
 * vouch for it) and can embed script.
 */
const ALLOWED_IMAGE_MIMES = new Set([
  'image/png',
  'image/jpeg',
  'image/gif',
  'image/webp',
]);

/** Max report-asset size — generous for logos/headers, far below the 100 MB document cap. */
const MAX_ASSET_BYTES = 5 * 1024 * 1024;

/** MinIO key prefix for report-designer image assets. */
const ASSET_PREFIX = 'reports/assets';

/** Strip path separators and unsafe characters from a client-supplied filename. */
function safeFilename(name: string): string {
  const base = name.split(/[\\/]/).pop() ?? 'image';
  const cleaned = base.replace(/[^A-Za-z0-9._-]/g, '_').slice(0, 80);
  return cleaned || 'image';
}

export const POST = withAuth(async ({ req, ctx }) => {
  const form = await req.formData().catch(() => {
    throw new ValidationError('invalid_form_data');
  });
  const file = form.get('file');
  if (!(file instanceof File)) throw new ValidationError('file_required');
  if (file.size === 0) throw new ValidationError('file_empty');
  if (file.size > MAX_ASSET_BYTES) throw new ValidationError('file_too_large');
  if (!ALLOWED_IMAGE_MIMES.has(file.type)) {
    throw new ValidationError('unsupported_image_type');
  }

  // Magic-byte gate — reject a content-type spoof before the object is stored.
  const buf = Buffer.from(await file.arrayBuffer());
  const magic = await validateMagicBytes(buf, file.type, 'image');
  if (!magic.ok) throw new ValidationError('image_content_mismatch');

  const key = `${ASSET_PREFIX}/${randomUUID()}-${safeFilename(file.name)}`;
  await storage.put(key, buf, magic.detectedMime ?? file.type);

  ctx.logger.info({ key, size: file.size }, 'report-designer: asset uploaded');
  return json({ key }, 201);
});
