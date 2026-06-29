import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ForbiddenError, NotFoundError } from '@/server/http/errors';
import { enforce } from '@/server/auth/acl';
import { storage } from '@/server/storage';
import { parseCsvFile, parseXlsxFile, detectFileFormat } from '@/server/services/data-import-parser.service';
import { discoverEntityFields } from '@/server/services/data-import-autodiscovery.service';
import { generateQualityReport } from '@/server/services/data-import-ai-quality.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const SAMPLE_LIMIT = 50;

export const POST = withAuth<{ batchId: string }>(async ({ ctx, claims, params }) => {
  const { batchId } = params;

  const batch = await ctx.prisma.data_import_batch.findUnique({ where: { id: batchId } });
  if (!batch) throw new NotFoundError('batch_not_found');
  if (batch.userId !== claims.sub) throw new ForbiddenError('not_owner');

  if (!(await enforce(claims.roles, `data_import:${batch.entityType}`, 'write'))) {
    throw new ForbiddenError('data_import_write_denied');
  }

  if (!batch.fileKeyParent) throw new NotFoundError('file_key_missing');

  const stream = await storage.get(batch.fileKeyParent);
  const chunks: Buffer[] = [];
  for await (const chunk of stream) chunks.push(Buffer.isBuffer(chunk) ? chunk : Buffer.from(chunk));
  const buf = Buffer.concat(chunks);

  const fmt = detectFileFormat(batch.fileName);
  const parsed = await (fmt === 'xlsx' ? parseXlsxFile(buf) : parseCsvFile(buf));
  const sample = parsed.rows.slice(0, SAMPLE_LIMIT);

  const fields = discoverEntityFields(batch.entityType);
  const report = await generateQualityReport(ctx, { fileSample: sample, fields });

  return json(report);
});
