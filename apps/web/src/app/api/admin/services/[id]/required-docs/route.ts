import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { requiredDocAttachSchema } from '@/server/http/schemas/docs-hours';
import { attachRequiredDocService, listRequiredDocsService } from '@/server/services/required-doc.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth<{ id: string }>(async ({ ctx, params }) =>
  json({ rows: await listRequiredDocsService(ctx, 'service', params.id) }),
);

export const POST = withAuth<{ id: string }>(async ({ req, ctx, params }) => {
  const raw = await req.json().catch(() => {
    throw new ValidationError('invalid_json');
  });
  const { dmsDefId } = requiredDocAttachSchema.parse(raw);
  return json(await attachRequiredDocService(ctx, 'service', params.id, dmsDefId), 201);
});
