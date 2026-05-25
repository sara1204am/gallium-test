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
 * TODO(form-redesign Phase 8): AI — after upload + workbench-form creation, the
 * analyze job (document → detectedType/schema/confidence write-back) must be
 * enqueued here. The NON-AI pre-flight already exists as
 * `getAnalyzableForm(ctx, workbenchFormId)` in authoring.service.ts; wire the
 * BullMQ producer to it once the Phase 8 AI service lands. No enqueue today.
 */

import { randomUUID } from 'node:crypto';
import { json } from '@/server/http/response';
import { ValidationError, BadRequestError } from '@/server/http/errors';
import { withAuth } from '@/server/http/with-auth';
import { storage } from '@/server/storage';
import { createWorkbenchFormService } from '@/server/services/form-engine/authoring.service';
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
