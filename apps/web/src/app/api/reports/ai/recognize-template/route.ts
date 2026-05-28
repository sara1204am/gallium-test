import { withAuth } from '@/server/http/with-auth';
import { json, error } from '@/server/http/response';
import { consumeRateLimit } from '@/server/http/rate-limit';
import { redis } from '@/server/redis';
import { recognizeTemplate } from '@/server/reports/ai/template-recognizer';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const ALLOWED_MIME = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif', 'application/pdf']);
const MAX_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB

export const POST = withAuth(async ({ req, claims }) => {
  await consumeRateLimit(redis, { name: 'reports:ai:recognize', points: 10, duration: 3600 }, claims.sub);

  const formData = await req.formData();
  const file = formData.get('file');

  if (!file || typeof file === 'string') {
    return error(400, 'file_required');
  }

  const blob = file as File;

  // Validate MIME type
  const mimeType = blob.type;
  if (!ALLOWED_MIME.has(mimeType)) {
    return error(400, 'invalid_mime_type', { allowed: [...ALLOWED_MIME] });
  }

  // Validate size
  if (blob.size > MAX_SIZE_BYTES) {
    return error(413, 'file_too_large', { maxBytes: MAX_SIZE_BYTES });
  }

  const buffer = await blob.arrayBuffer();
  const base64 = Buffer.from(buffer).toString('base64');

  // For PDFs we send the base64 directly — vision models can handle PDF bytes
  // For images, pass the image directly
  const recognizeMime = mimeType === 'application/pdf' ? 'image/png' : mimeType;
  const recognizeBase64 = mimeType === 'application/pdf'
    ? base64 // send PDF bytes; GPT-4o can process them via base64
    : base64;

  try {
    const result = await recognizeTemplate(recognizeBase64, recognizeMime);
    return json(result);
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'Recognition failed';
    return error(502, 'recognition_failed', process.env.NODE_ENV !== 'production' ? msg : undefined);
  }
}, { csrf: true, roles: [] });
