import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { importPreviewSchema } from '@/server/http/schemas/address-book';
import { parseContactFile, detectFormat } from '@/lib/contact-import';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

/** Max upload size: 10 MB */
const MAX_BYTES = 10 * 1024 * 1024;

export const POST = withAuth(async ({ req }) => {
  const contentType = req.headers.get('content-type') ?? '';
  if (!contentType.includes('multipart/form-data')) {
    throw new ValidationError('expected multipart/form-data');
  }

  const form = await req.formData();
  const file = form.get('file');
  if (!file || typeof file === 'string') throw new ValidationError('file_required');

  // Size guard
  const arrayBuf = await file.arrayBuffer();
  if (arrayBuf.byteLength > MAX_BYTES) throw new ValidationError('file_too_large');
  const buf = Buffer.from(arrayBuf);

  const meta = importPreviewSchema.parse({
    format: form.get('format') ?? undefined,
    officeId: form.get('officeId') ?? undefined,
    encoding: form.get('encoding') ?? undefined,
  });

  const format = meta.format ?? detectFormat(file.name ?? '', file.type ?? '');
  const encoding = (meta.encoding ?? 'utf-8') as BufferEncoding;

  const result = parseContactFile(buf, format, encoding);
  return json(result);
});
