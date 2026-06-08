import { fileTypeFromBuffer } from 'file-type';
import { type NextRequest, NextResponse } from 'next/server';
import { withAuth } from '@/server/http/with-auth';
import { json, error } from '@/server/http/response';
import { consumeRateLimit } from '@/server/http/rate-limit';
import { redis } from '@/server/redis';
import { HttpError } from '@/server/http/errors';
import type { RequestContext } from '@/server/http/context';
import type { AccessClaims } from '@/server/auth/jwt';
import { recognizeImageToSpec, recognizePdfToSpec } from '@/server/services/report-import.service';
import { scanner } from '@/server/scan';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// F1: image formats. F2a: PDF added. F2b: DOCX routed to async worker pipeline.
const IMAGE_MIME = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);
const PDF_MIME = 'application/pdf';
const DOCX_MIME = 'application/vnd.openxmlformats-officedocument.wordprocessingml.document';
const MAX_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB

function isDocx(ft: { mime: string } | undefined, buffer: Buffer, fileName: string): boolean {
  if (ft?.mime === DOCX_MIME) return true;
  return (
    ft?.mime === 'application/zip' &&
    fileName.toLowerCase().endsWith('.docx') &&
    buffer[0] === 0x50 && buffer[1] === 0x4b && buffer[2] === 0x03 && buffer[3] === 0x04
  );
}

// Exported for unit testing without the auth/CSRF wrapper.
export async function handleImportDocument(
  { req, ctx }: { req: NextRequest | Request; ctx: RequestContext; claims: AccessClaims | { sub: string } },
): Promise<NextResponse> {
  const formData = await req.formData();
  const file = formData.get('file');
  if (!file || typeof file === 'string') return error(400, 'file_required');

  const blob = file as File;
  if (blob.size > MAX_SIZE_BYTES) return error(413, 'file_too_large', { maxBytes: MAX_SIZE_BYTES });

  const buffer = Buffer.from(await blob.arrayBuffer());

  // Magic-byte validation (rules/security.md): trust the bytes, not the label.
  const ft = await fileTypeFromBuffer(buffer);
  const fileName = (blob as File).name ?? '';
  if (isDocx(ft, buffer, fileName)) {
    // DOCX import is temporarily unsupported: the host-local worker has no
    // LibreOffice (the container that bundled it is disabled — see the worker
    // block in docker-compose.yml). Template import works from image + PDF only
    // until the LibreOffice-free DOCX path (docx-preview + Puppeteer) lands.
    (ctx as RequestContext).logger.info({ fileName }, 'reports: DOCX import rejected — temporarily unsupported');
    return error(415, 'docx_unsupported');
  }

  if (!ft || (!IMAGE_MIME.has(ft.mime) && ft.mime !== PDF_MIME)) {
    return error(400, 'invalid_file', { allowed: [...IMAGE_MIME, PDF_MIME] });
  }

  // F5 hardening (security.md "File Uploads"): virus-scan before the bytes reach
  // the vision pipeline. Image/PDF are scanned inline here since the request is
  // already synchronous; DOCX is scanned in the worker before conversion.
  const scan = await scanner.scanBuffer(buffer);
  if (scan.status === 'INFECTED') {
    (ctx as RequestContext).logger.warn(
      { signature: scan.signature, mime: ft.mime },
      'reports: document import rejected — infected file',
    );
    return error(422, 'file_infected', process.env.NODE_ENV !== 'production' ? { signature: scan.signature } : undefined);
  }

  try {
    const { spec, previewImage, previewMimeType } =
      ft.mime === PDF_MIME
        ? await recognizePdfToSpec(ctx as RequestContext, buffer)
        : await recognizeImageToSpec(ctx as RequestContext, buffer.toString('base64'), ft.mime);
    return json({ spec, previewImage, previewMimeType });
  } catch (err) {
    if (err instanceof HttpError) {
      (ctx as RequestContext).logger.warn({ err, code: err.code }, 'reports: document recognition rejected');
      return error(err.status, err.code, process.env.NODE_ENV !== 'production' ? err.details : undefined);
    }
    // Non-HttpError (e.g. the vision provider chain failing) is otherwise opaque
    // to the client — log the real cause so it is diagnosable from the server.
    (ctx as RequestContext).logger.error({ err }, 'reports: document recognition failed');
    const msg = err instanceof Error ? err.message : 'recognition_failed';
    return error(502, 'recognition_failed', process.env.NODE_ENV !== 'production' ? msg : undefined);
  }
}

export const POST = withAuth(async ({ req, ctx, claims }) => {
  await consumeRateLimit(redis, { name: 'reports:ai:import', points: 25, duration: 3600 }, claims.sub);
  return handleImportDocument({ req, ctx, claims });
}, { csrf: true, roles: [] });
