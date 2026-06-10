import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { alertCreateSchema } from '@/server/http/schemas/alert';
import {
  createBeneficiaryAlertService,
  listBeneficiaryAlertsService,
} from '@/server/services/beneficiary-alert.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth<{ id: string }>(async ({ ctx, params }) => {
  const rows = await listBeneficiaryAlertsService(ctx, params.id);
  return json({ rows });
});

export const POST = withAuth<{ id: string }>(async ({ req, ctx, params, claims }) => {
  const raw = await req.json().catch(() => { throw new ValidationError('invalid_json'); });
  const input = alertCreateSchema.parse(raw);
  const result = await createBeneficiaryAlertService(ctx, params.id, input, claims.sub);
  return json(result, 201);
});
