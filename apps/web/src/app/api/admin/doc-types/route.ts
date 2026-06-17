import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { docTypeCreateSchema } from '@/server/http/schemas/docs-hours';
import { createDocTypeService, listDocTypesService } from '@/server/services/doc-type.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth(async ({ ctx }) => json({ rows: await listDocTypesService(ctx) }));

export const POST = withAuth(async ({ req, ctx }) => {
  const raw = await req.json().catch(() => {
    throw new ValidationError('invalid_json');
  });
  const input = docTypeCreateSchema.parse(raw);
  return json(await createDocTypeService(ctx, input), 201);
});
