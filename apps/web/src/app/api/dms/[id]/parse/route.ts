import { NextResponse } from 'next/server';
import { json } from '@/server/http/response';
import { NotFoundError } from '@/server/http/errors';
import { withAuth } from '@/server/http/with-auth';
import { parseDocQueue } from '@/server/queues/parse-doc.queue';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const PARSEABLE_MIMES = new Set([
  'application/pdf',
  'application/vnd.openxmlformats-officedocument.wordprocessingml.document',
]);

export const POST = withAuth<{ id: string }>(async ({ ctx, claims, params }) => {
  const { id } = params;

  const doc = await ctx.prisma.dms.findUnique({ where: { id, softDelete: false } });
  if (!doc) throw new NotFoundError();

  const mime = doc.fileMime ?? '';
  const isParseable = PARSEABLE_MIMES.has(mime) || doc.filePath.endsWith('.pdf') || doc.filePath.endsWith('.docx');
  if (!isParseable) {
    return NextResponse.json({ error: { code: 'unsupported_format' } }, { status: 422 });
  }

  await ctx.prisma.dms.update({ where: { id }, data: { parseStatus: 'QUEUED', updatedAt: Date.now() } });

  const job = await parseDocQueue.add('parse', {
    documentId: id,
    filePath: doc.filePath,
    fileName: doc.fileName,
    fileMime: mime,
    userId: claims.sub,
  });

  return json({ jobId: job.id, parseStatus: 'QUEUED' });
});
