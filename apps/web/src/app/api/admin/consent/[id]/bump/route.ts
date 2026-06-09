import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { bumpAgreementService } from '@/server/services/consent.service';

export const POST = withAuth<{ id: string }>(async ({ ctx, params }) => {
  const { id } = params;
  return json(await bumpAgreementService(ctx, id), 201);
});
