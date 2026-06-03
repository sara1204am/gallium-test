import { fromBuffer } from 'file-type';
import { type NextRequest, NextResponse } from 'next/server';
import { withAuth } from '@/server/http/with-auth';
import { json, error } from '@/server/http/response';
import { consumeRateLimit } from '@/server/http/rate-limit';
import { redis } from '@/server/redis';
import { HttpError } from '@/server/http/errors';
import type { RequestContext } from '@/server/http/context';
import type { AccessClaims } from '@/server/auth/jwt';
import { recognizeImageToSpec } from '@/server/services/report-import.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// F1: image formats only. PDF/DOCX are handled by the worker pipeline in F2.
const ALLOWED_MIME = new Set(['image/png', 'image/jpeg', 'image/webp', 'image/gif']);
const MAX_SIZE_BYTES = 10 * 1024 * 1024; // 10 MB

// Exported for unit testing without the auth/CSRF wrapper.
export async function handleImportDocument(
  { req, ctx, claims }: { req: NextRequest | Request; ctx: RequestContext; claims: AccessClaims | { sub: string } },
): Promise<NextResponse> {
  const formData = await req.formData();
  const file = formData.get('file');
  if (!file || typeof file === 'string') return error(400, 'file_required');

  const blob = file as File;
  if (blob.size > MAX_SIZE_BYTES) return error(413, 'file_too_large', { maxBytes: MAX_SIZE_BYTES });

  const buffer = Buffer.from(await blob.arrayBuffer());

  // Magic-byte validation (rules/security.md): trust the bytes, not the label.
  const ft = await fromBuffer(buffer);
  if (!ft || !ALLOWED_MIME.has(ft.mime)) {
    return error(400, 'invalid_file', { allowed: [...ALLOWED_MIME] });
  }

  try {
    const spec = await recognizeImageToSpec(ctx as RequestContext, buffer.toString('base64'), ft.mime);
    return json({ spec });
  } catch (err) {
    if (err instanceof HttpError) {
      return error(err.status, err.code, process.env.NODE_ENV !== 'production' ? err.details : undefined);
    }
    const msg = err instanceof Error ? err.message : 'recognition_failed';
    return error(502, 'recognition_failed', process.env.NODE_ENV !== 'production' ? msg : undefined);
  }
}

export const POST = withAuth(async ({ req, ctx, claims }) => {
  await consumeRateLimit(redis, { name: 'reports:ai:import', points: 10, duration: 3600 }, claims.sub);
  return handleImportDocument({ req, ctx, claims });
}, { csrf: true, roles: [] });
