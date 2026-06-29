import { z } from 'zod';
import type { Readable } from 'node:stream';
import type { NextRequest, NextResponse } from 'next/server';
import { withAuth } from '@/server/http/with-auth';
import { json, error } from '@/server/http/response';
import { consumeRateLimit } from '@/server/http/rate-limit';
import { redis } from '@/server/redis';
import { HttpError } from '@/server/http/errors';
import type { RequestContext } from '@/server/http/context';
import type { AccessClaims } from '@/server/auth/jwt';
import { storage } from '@/server/storage';
import { recognizePdfToSpec } from '@/server/services/report-import.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const bodySchema = z.object({ importId: z.string().min(1).max(50) }).strict();

async function streamToBuffer(stream: Readable): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk as Uint8Array));
  return Buffer.concat(chunks);
}

// Exported for unit testing without the auth/CSRF wrapper.
export async function handleRecognizeConverted(
  { req, ctx, claims }: { req: NextRequest | Request; ctx: RequestContext; claims: AccessClaims | { sub: string } },
): Promise<NextResponse> {
  const rawBody = await req.json().catch(() => null);
  const parsed = bodySchema.safeParse(rawBody);
  if (!parsed.success) return error(400, 'invalid_body', parsed.error.flatten());

  // Ownership check: findFirst scoped to the caller's userId prevents reading
  // another user's pdfKey (server-controlled key mapping, never client-supplied).
  const row = await ctx.prisma.reportDocumentImport.findFirst({
    where: { id: parsed.data.importId, ownerId: claims.sub },
  });
  if (!row) return error(404, 'import_not_found');
  if (row.status !== 'converted') return error(409, 'not_ready');
  if (!row.pdfKey) return error(404, 'import_not_found');

  try {
    const pdf = await streamToBuffer(await storage.get(row.pdfKey));
    const { spec, previewImage, previewMimeType } = await recognizePdfToSpec(ctx as RequestContext, pdf);
    await ctx.prisma.reportDocumentImport.update({
      where: { id: row.id },
      data: {
        status: 'recognized',
        specJson: spec as unknown as Parameters<typeof ctx.prisma.reportDocumentImport.update>[0]['data']['specJson'],
        updatedAt: Date.now() / 1000,
      },
    });
    // Best-effort cleanup of the transient S3 objects.
    await storage.delete(row.sourceKey).catch(() => undefined);
    await storage.delete(row.pdfKey).catch(() => undefined);
    return json({ spec, previewImage, previewMimeType });
  } catch (err) {
    if (err instanceof HttpError) {
      return error(err.status, err.code, process.env.NODE_ENV !== 'production' ? err.details : undefined);
    }
    const msg = err instanceof Error ? err.message : 'recognition_failed';
    return error(502, 'recognition_failed', process.env.NODE_ENV !== 'production' ? msg : undefined);
  }
}

export const POST = withAuth(
  async ({ req, ctx, claims }) => {
    await consumeRateLimit(redis, { name: 'reports:ai:import', points: 25, duration: 3600 }, claims.sub);
    return handleRecognizeConverted({ req, ctx, claims });
  },
  { csrf: true, roles: [] },
);
