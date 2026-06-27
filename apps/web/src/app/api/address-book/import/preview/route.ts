import { z } from 'zod';
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError, ForbiddenError } from '@/server/http/errors';
import { enforce } from '@/server/auth/acl';
import { parseContactFile, detectFileFormat } from '@/server/services/data-import-parser.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

const metaSchema = z.object({
  format: z.enum(['csv', 'xlsx']).optional(),
  officeId: z.string().max(50).optional(),
  encoding: z.enum(['utf-8', 'latin1', 'windows-1252']).default('utf-8'),
  fileName: z.string().max(255).optional(),
});

const MAX_BYTES = 10 * 1024 * 1024;

export const POST = withAuth(async ({ req, claims }) => {
  if (!(await enforce(claims.roles, 'data_import:address_book', 'write'))) {
    throw new ForbiddenError('data_import_write_denied');
  }

  const form = await req.formData().catch(() => { throw new ValidationError('invalid_form'); });
  const file = form.get('file');
  if (!file || typeof file === 'string') throw new ValidationError('file_required');

  const arrayBuf = await file.arrayBuffer();
  if (arrayBuf.byteLength > MAX_BYTES) throw new ValidationError('file_too_large');
  const buf = Buffer.from(arrayBuf);

  const meta = metaSchema.parse({
    format: (form.get('format') as string) ?? undefined,
    officeId: (form.get('officeId') as string) ?? undefined,
    encoding: (form.get('encoding') as string) ?? undefined,
    fileName: (form.get('fileName') as string) ?? undefined,
  });

  const fileName = meta.fileName ?? (file instanceof File ? file.name : '');
  const format = meta.format ?? detectFileFormat(fileName);
  const result = await parseContactFile(buf, format, meta.encoding);
  return json(result);
});
