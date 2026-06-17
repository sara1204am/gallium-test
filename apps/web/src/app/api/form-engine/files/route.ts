/**
 * POST /api/form-engine/files
 *
 * Accept a multipart/form-data file upload, stream it to MinIO, then create a
 * workbench form whose `fileKey`/`fileName`/`fileSize`/`fileType` reference the
 * uploaded object. Returns the MinIO key plus the created workbench form so the
 * Workbench can navigate straight to the editor.
 *
 * Storage rules (storage.md):
 *   - Key format: form-engine/uploads/{uuid}-{sanitized-filename}
 *   - No BYTEA — only the MinIO key lives in Postgres.
 *   - Max 100 MB (configurable).
 *   - Allow only document MIME types relevant to form ingestion.
 *
 * Casbin: form-engine / author.
 *
 * Phase 8b: after the workbench form is created, the analyze job is enqueued via
 * `enqueueAnalyze` (document → detectedType/schema/confidence write-back). The
 * non-AI pre-flight (`getAnalyzableForm`) is reused by the enqueue helper; the
 * worker streams `form-engine:analyze:*` progress to the Workbench. Enqueue is
 * best-effort — a queue failure does not fail the upload (the row stays
 * `uploaded` and can be re-analyzed from the Workbench).
 */

import { randomUUID } from 'node:crypto';
import { fileTypeFromBuffer } from 'file-type';
import { json } from '@/server/http/response';
import { ValidationError, BadRequestError } from '@/server/http/errors';
import { withAuth } from '@/server/http/with-auth';
import { storage } from '@/server/storage';
import { createWorkbenchFormService } from '@/server/services/form-engine/authoring.service';
import { enqueueAnalyze } from '@/server/services/form-engine/ingest.service';
import { enforceFe } from '../_helpers/fe-auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const MAX_UPLOAD_BYTES = 100 * 1024 * 1024; // 100 MB

/** Allowed source-document MIME types for form ingestion. */
const ALLOWED_MIME_TYPES = new Set([
  'application/pdf',
  'application/msword',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
  'image/png',
  'image/jpeg',
  'image/webp',
  'image/tiff',
  'image/gif',
]);

export const POST = withAuth(async ({ req, claims, ctx }) => {
  await enforceFe(claims.roles, 'author');

  const contentType = req.headers.get('content-type') ?? '';
  if (!contentType.startsWith('multipart/form-data')) {
    throw new ValidationError('multipart_required');
  }

  let formData: FormData;
  try {
    formData = await req.formData();
  } catch {
    throw new BadRequestError('invalid_multipart');
  }

  const fileEntry = formData.get('file');
  if (!(fileEntry instanceof File)) {
    throw new ValidationError('file_field_required');
  }

  const file = fileEntry;
  const originalName = file.name || 'upload';
  const mime = file.type || 'application/octet-stream';

  // MIME allow-list (basic). Magic-bytes verification is performed by the
  // analyze worker (Phase 8) after upload.
  if (!ALLOWED_MIME_TYPES.has(mime)) {
    throw new ValidationError(`unsupported_mime: ${mime}`);
  }

  const arrayBuf = await file.arrayBuffer();
  const buf = Buffer.from(arrayBuf);
  if (buf.length > MAX_UPLOAD_BYTES) {
    throw new BadRequestError(
      `file_too_large: max ${Math.floor(MAX_UPLOAD_BYTES / 1024 / 1024)} MB`,
    );
  }

  // SECURITY (REQUIREMENTS R12d): verify MAGIC BYTES before storing — the
  // client-declared MIME header is not trusted. For types with a detectable
  // signature, the sniffed type MUST be in the allow-list (this rejects e.g. an
  // executable renamed `.pdf`). Legacy formats with no reliable signature
  // (e.g. `application/msword`) return `undefined` and fall back to the header
  // allow-list already enforced above.
  const detected = await fileTypeFromBuffer(buf);
  if (detected && !ALLOWED_MIME_TYPES.has(detected.mime)) {
    throw new ValidationError(`mime_mismatch: declared ${mime}, detected ${detected.mime}`);
  }

  // Sanitize filename: strip directory traversal, collapse dot-runs, cap length.
  const safeName = originalName
    .replace(/[/\\]/g, '')
    .replace(/\.{2,}/g, '.')
    .slice(0, 255);

  const key = `form-engine/uploads/${randomUUID()}-${safeName}`;
  const { etag } = await storage.put(key, buf, mime);

  ctx.logger.info(
    { key, size: buf.length, mime, etag },
    'form-engine: file uploaded to MinIO',
  );

  // Create the workbench form that owns this upload. The Workbench links the
  // editor to the document via this row's fileKey.
  const workbenchForm = await createWorkbenchFormService(ctx, {
    title: originalName,
    fileName: originalName,
    fileSize: buf.length,
    fileType: mime,
    fileKey: key,
    status: 'uploaded',
  });

  // Kick off the async AI analyze job (document → schema). Best-effort: a queue
  // failure leaves the row at `uploaded` (re-analyzable from the Workbench) and
  // does not fail the upload response.
  try {
    await enqueueAnalyze(ctx, workbenchForm.id);
  } catch (err) {
    ctx.logger.error({ err, workbenchFormId: workbenchForm.id }, 'form-engine: analyze enqueue failed');
  }

  return json(
    {
      key,
      name: originalName,
      size: buf.length,
      mime,
      etag,
      workbenchForm,
    },
    201,
  );
});
