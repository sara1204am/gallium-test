import { ROLES } from '@ga10/shared';
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { uploadFieldSchema } from '@/server/http/schemas/system-settings';
import {
  deleteSystemAsset,
  uploadSystemAsset,
} from '@/server/system-settings/upload';
import { enqueueFaviconResize } from '@/server/queues/system-settings.queue';
import { getRuntimeValue } from '@/server/system-settings/runtime';

const MB = 1024 * 1024;

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth(
  async ({ req, ctx, claims }) => {
    const form = await req.formData();
    const field = uploadFieldSchema.parse(form.get('field'));
    const file = form.get('file');
    if (!(file instanceof File)) throw new ValidationError('file_missing');
    const buffer = Buffer.from(await file.arrayBuffer());
    const maxBytes = (await getRuntimeValue(ctx, 'upload_max_bytes_branding')) * MB;
    const result = await uploadSystemAsset(field, file.name, buffer, file.type, maxBytes);
    if (field === 'favicon') {
      await enqueueFaviconResize(result.key, claims.sub);
    }
    return json(result);
  },
  { roles: [ROLES.SUPER_ADMIN] },
);

export const DELETE = withAuth(
  async ({ req }) => {
    const key = req.nextUrl.searchParams.get('key');
    if (!key) throw new ValidationError('key_missing');
    await deleteSystemAsset(key);
    return json({ ok: true });
  },
  { roles: [ROLES.SUPER_ADMIN] },
);
