import { withAuth } from '@/server/http/with-auth';
import { json, error } from '@/server/http/response';
import { consentActivateSchema } from '@/server/http/schemas/consent';
import { getAgreementService, setAgreementActiveService } from '@/server/services/consent.service';

export const GET = withAuth<{ id: string }>(async ({ ctx, params }) => {
  const { id } = params;
  return json(await getAgreementService(ctx, id));
});

export const PUT = withAuth<{ id: string }>(async ({ req, ctx, params }) => {
  const { id } = params;
  const body = await req.json().catch(() => null);
  const parsed = consentActivateSchema.safeParse(body);
  if (!parsed.success) return error(400, 'invalid', parsed.error.flatten());
  return json(await setAgreementActiveService(ctx, id, parsed.data.isActive));
});
