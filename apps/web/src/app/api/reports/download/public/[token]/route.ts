import { type NextRequest, NextResponse } from 'next/server';
import type { Readable } from 'node:stream';
import { prisma } from '@/server/prisma';
import { redis } from '@/server/redis';
import { consumeRateLimit } from '@/server/http/rate-limit';
import { storage } from '@/server/storage/storage';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Public, token-based report download. The token is the report's SHA-256 hash
// (unique, unguessable) — same public-access model as /verify/[hash]. No auth:
// the recipient of an emailed report is not the requester, so an authenticated
// route can't serve them. Rate-limited per IP (brief §13).

const MIME: Record<string, string> = {
  pdf: 'application/pdf',
  docx: 'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
};

function getClientIp(req: NextRequest): string {
  return (
    req.headers.get('x-forwarded-for')?.split(',')[0]?.trim() ??
    req.headers.get('x-real-ip') ??
    'unknown'
  );
}

async function streamToBuffer(stream: Readable): Promise<Buffer> {
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(chunk as Buffer);
  return Buffer.concat(chunks);
}

export async function GET(req: NextRequest, routeCtx: { params: Promise<{ token: string }> }) {
  const { token } = await routeCtx.params;

  try {
    await consumeRateLimit(redis, { name: 'reports:download:public', points: 30, duration: 60 }, getClientIp(req));
  } catch {
    return new NextResponse('Too many requests', { status: 429 });
  }

  // SHA-256 hex is 64 chars; reject anything that obviously isn't a token.
  if (!token || token.length < 16) {
    return new NextResponse('Not found', { status: 404 });
  }

  const report = await prisma.generatedReport.findFirst({
    where: { hash: token, status: 'done' },
    select: { id: true, filePath: true, output: true },
  });
  if (!report?.filePath) {
    return new NextResponse('Not found', { status: 404 });
  }

  const body = await streamToBuffer(await storage.get(report.filePath));
  const ext = report.output === 'docx' ? 'docx' : 'pdf';
  return new NextResponse(new Uint8Array(body), {
    headers: {
      'Content-Type': MIME[report.output ?? 'pdf'] ?? 'application/octet-stream',
      'Content-Disposition': `attachment; filename="report-${report.id}.${ext}"`,
      'Cache-Control': 'private, no-store',
    },
  });
}
