import { withAuth } from '@/server/http/with-auth';
import { json, error } from '@/server/http/response';
import { TooManyRequestsError, ValidationError } from '@/server/http/errors';
import { bugReportSubmitMetaSchema } from '@/server/http/schemas/bug-reports';
import { submitBugReport } from '@/server/services/bug-report.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_TOTAL_BYTES = 10 * 1024 * 1024;
const ALLOWED_SCREENSHOT_MIME = new Set(['image/png', 'image/jpeg']);
const ALLOWED_VIDEO_MIME = new Set(['video/webm', 'video/mp4']);

export const POST = withAuth(async ({ req, ctx, claims }) => {
  if (!ctx.user) throw new ValidationError('missing_user_context');

  const contentType = req.headers.get('content-type') ?? '';
  if (!contentType.startsWith('multipart/form-data')) {
    return error(415, 'unsupported_media_type');
  }

  let form: FormData;
  try {
    form = await req.formData();
  } catch {
    return error(400, 'invalid_multipart');
  }

  const metaRaw = form.get('meta');
  if (typeof metaRaw !== 'string') return error(400, 'meta_missing');
  let metaParsed: unknown;
  try {
    metaParsed = JSON.parse(metaRaw);
  } catch {
    return error(400, 'meta_invalid_json');
  }
  const meta = bugReportSubmitMetaSchema.safeParse(metaParsed);
  if (!meta.success) return error(400, 'invalid', meta.error.flatten());

  const screenshotEntry = form.get('screenshot');
  const videoEntry = form.get('video');
  let screenshotBuf: { buffer: Buffer; mime: string } | null = null;
  let videoBuf: { buffer: Buffer; mime: string } | null = null;
  let totalBytes = 0;

  if (screenshotEntry && screenshotEntry instanceof Blob) {
    if (!ALLOWED_SCREENSHOT_MIME.has(screenshotEntry.type)) {
      return error(400, 'invalid_screenshot_mime');
    }
    const buf = Buffer.from(await screenshotEntry.arrayBuffer());
    totalBytes += buf.byteLength;
    if (totalBytes > MAX_TOTAL_BYTES) return error(413, 'payload_too_large');
    screenshotBuf = { buffer: buf, mime: screenshotEntry.type };
  }
  if (videoEntry && videoEntry instanceof Blob) {
    if (!ALLOWED_VIDEO_MIME.has(videoEntry.type)) {
      return error(400, 'invalid_video_mime');
    }
    const buf = Buffer.from(await videoEntry.arrayBuffer());
    totalBytes += buf.byteLength;
    if (totalBytes > MAX_TOTAL_BYTES) return error(413, 'payload_too_large');
    videoBuf = { buffer: buf, mime: videoEntry.type };
  }

  try {
    const result = await submitBugReport(ctx, {
      userId: claims.sub,
      meta: meta.data,
      screenshot: screenshotBuf,
      video: videoBuf,
    });
    return json(result, 200);
  } catch (err) {
    if (err instanceof TooManyRequestsError) {
      return error(429, 'rate_limited', { retryAfter: 60 });
    }
    throw err;
  }
});
