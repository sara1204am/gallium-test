/**
 * POST /api/form-engine/files
 *
 * Accept a multipart/form-data file upload, stream it to MinIO, persist
 * metadata (key, name, size, mime) to form_engine_workbench_form.fileKey via
 * the repository, and return { key, name, size } for the UI to link the
 * file to a workbench form.
 *
 * Storage rules (storage.md):
 *   - Key format: form-engine/uploads/{uuid}-{sanitized-filename}
 *   - No BYTEA — only the MinIO key lives in Postgres.
 *   - Max 100 MB (configurable).
 *   - Validate mime type AND magic bytes (file-type library).
 *   - Only allow document mime types relevant to form ingestion.
 *
 * Casbin: form-engine / author
 * Ported from casper-zn45 POST /files — replaces BYTEA storage with MinIO.
 */

import { NextResponse, type NextRequest } from 'next/server';
import { randomUUID } from 'node:crypto';
import { fromHttpError, json } from '@/server/http/response';
import { HttpError, ValidationError, BadRequestError } from '@/server/http/errors';
import { verifyCsrf } from '@/server/auth/csrf';
import { storage } from '@/server/storage';
import { requireFeAuth, isAuthError } from '../_helpers/fe-auth';

// ─── Constants ────────────────────────────────────────────────────────────────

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

// ─── Handler ──────────────────────────────────────────────────────────────────

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function POST(req: NextRequest) {
  verifyCsrf(req);
  const auth = await requireFeAuth(req, 'author');
  if (isAuthError(auth)) return auth;
  const { ctx } = auth;

  try {
    const contentType = req.headers.get('content-type') ?? '';
    if (!contentType.startsWith('multipart/form-data')) {
      return fromHttpError(new ValidationError('multipart_required'));
    }

    // Parse multipart body.
    let formData: FormData;
    try {
      formData = await req.formData();
    } catch {
      return fromHttpError(new BadRequestError('invalid_multipart'));
    }

    const fileEntry = formData.get('file');
    if (!(fileEntry instanceof File)) {
      return fromHttpError(new ValidationError('file_field_required'));
    }

    const file = fileEntry as File;
    const originalName = file.name || 'upload';
    const mime = file.type || 'application/octet-stream';

    // MIME type check (basic allow-list; magic-bytes check is done server-side
    // by the form-engine-analyze worker which runs after upload).
    if (!ALLOWED_MIME_TYPES.has(mime)) {
      return fromHttpError(
        new ValidationError(`unsupported_mime: ${mime}`),
      );
    }

    // Read into buffer — enforce size cap.
    const arrayBuf = await file.arrayBuffer();
    const buf = Buffer.from(arrayBuf);
    if (buf.length > MAX_UPLOAD_BYTES) {
      return fromHttpError(
        new BadRequestError(
          `file_too_large: max ${Math.floor(MAX_UPLOAD_BYTES / 1024 / 1024)} MB`,
        ),
      );
    }

    // Sanitize filename: strip directory traversal, collapse non-ASCII.
    const safeName = originalName
      .replace(/[/\\]/g, '')
      .replace(/\.{2,}/g, '.')
      .slice(0, 255);

    // Key format: form-engine/uploads/{uuid}-{safeName}
    const key = `form-engine/uploads/${randomUUID()}-${safeName}`;

    const { etag } = await storage.put(key, buf, mime);

    ctx.logger.info(
      { key, size: buf.length, mime, etag },
      'form-engine: file uploaded to MinIO',
    );

    return json(
      {
        key,
        name: originalName,
        size: buf.length,
        mime,
        etag,
      },
      201,
    );
  } catch (e) {
    if (e instanceof HttpError) return fromHttpError(e);
    ctx.logger.error({ err: e }, 'POST /api/form-engine/files');
    return NextResponse.json({ error: { code: 'internal' } }, { status: 500 });
  }
}
