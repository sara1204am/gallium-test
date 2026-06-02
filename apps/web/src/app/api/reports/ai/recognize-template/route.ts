import { withAuth } from '@/server/http/with-auth';
import { json, error } from '@/server/http/response';
import { consumeRateLimit } from '@/server/http/rate-limit';
import { redis } from '@/server/redis';
import { HttpError } from '@/server/http/errors';
import { recognizeTemplate } from '@/server/reports/ai/template-recognizer';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Only real raster image types are accepted. The vision provider needs actual
// image bytes; we must NOT pretend a PDF/DOCX is an image (the previous version
// relabelled PDF bytes as image/png, which the model cannot decode).
//
// TODO(rasterize): once a server-side PDF->PNG rasterizer is available
// (e.g. pdfjs-dist + @napi-rs/canvas, or a headless-Chromium screenshot of
// page 1), accept application/pdf here, rasterize page 1 to PNG, and pass the
// PNG base64 + 'image/png' to recognizeTemplate. No such rasterizer is wired
// in the repo today, so PDF/DOCX are rejected below.
const ALLOWED_MIME = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);
const MAX_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB

export const POST = withAuth(async ({ req, ctx, claims }) => {
  await consumeRateLimit(redis, { name: 'reports:ai:recognize', points: 10, duration: 3600 }, claims.sub);

  const formData = await req.formData();
  const file = formData.get('file');

  if (!file || typeof file === 'string') {
    return error(400, 'file_required');
  }

  const blob = file as File;

  // Validate MIME type. PDF/DOCX are rejected with a clear message until a
  // server-side rasterizer is wired (see ALLOWED_MIME note above).
  const mimeType = blob.type;
  if (mimeType === 'application/pdf' || mimeType.includes('officedocument') || mimeType === 'application/msword') {
    return error(415, 'rasterization_unsupported', {
      message: 'PDF/DOCX rasterization not yet supported; upload an image (png/jpeg/webp/gif).',
    });
  }
  if (!ALLOWED_MIME.has(mimeType)) {
    return error(400, 'invalid_mime_type', { allowed: [...ALLOWED_MIME] });
  }

  // Validate size
  if (blob.size > MAX_SIZE_BYTES) {
    return error(413, 'file_too_large', { maxBytes: MAX_SIZE_BYTES });
  }

  const buffer = await blob.arrayBuffer();
  const base64 = Buffer.from(buffer).toString('base64');

  try {
    const result = await recognizeTemplate(ctx, base64, mimeType);
    return json(result);
  } catch (err) {
    // Validation/parse failures surface as HttpError (e.g. BadRequestError);
    // re-map by status so a malformed model response returns 400, while
    // upstream/provider failures stay 502.
    if (err instanceof HttpError) {
      return error(err.status, err.code, process.env.NODE_ENV !== 'production' ? err.details : undefined);
    }
    const msg = err instanceof Error ? err.message : 'Recognition failed';
    return error(502, 'recognition_failed', process.env.NODE_ENV !== 'production' ? msg : undefined);
  }
}, { csrf: true, roles: [] });
