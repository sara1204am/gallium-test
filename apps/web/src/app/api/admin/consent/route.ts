import { withAuth } from '@/server/http/with-auth';
import { json, error } from '@/server/http/response';
import { consentCreateSchema, consentListQuerySchema } from '@/server/http/schemas/consent';
import { listAgreementsService, createAgreementService } from '@/server/services/consent.service';

export const GET = withAuth(async ({ req, ctx }) => {
  const { searchParams } = new URL(req.url);
  const query = consentListQuerySchema.safeParse(Object.fromEntries(searchParams));
  if (!query.success) return error(400, 'invalid', query.error.flatten());
  return json(await listAgreementsService(ctx, query.data.audience));
});

export const POST = withAuth(async ({ req, ctx }) => {
  const body = await req.json().catch(() => null);
  const parsed = consentCreateSchema.safeParse(body);
  if (!parsed.success) return error(400, 'invalid', parsed.error.flatten());
  return json(await createAgreementService(ctx, parsed.data), 201);
});
