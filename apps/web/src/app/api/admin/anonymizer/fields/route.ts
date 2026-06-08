import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { anonymizerFieldsQuerySchema } from '@/server/http/schemas/anonymizer';
import { fieldsService } from '@/server/services/anonymizer.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth(async ({ req, ctx }) => {
  const { entityType, entityId } = anonymizerFieldsQuerySchema.parse(
    Object.fromEntries(req.nextUrl.searchParams),
  );
  return json({ fields: await fieldsService(ctx, entityType, entityId) });
});
