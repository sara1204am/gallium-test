import { withAuth } from '@/server/http/with-auth';
import { withListHandler } from '@/server/http/list-handler';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { beneficiaryCreateSchema, beneficiaryListQuerySchema } from '@/server/http/schemas/beneficiary';
import {
  createBeneficiaryService,
  listBeneficiariesService,
} from '@/server/services/beneficiary.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// List: shared toolkit wrapper parses the query (cursor/limit/sort/search/filter
// + status/genderCt/officeId), the service translates filter groups server-side.
export const GET = withListHandler(beneficiaryListQuerySchema, listBeneficiariesService);

export const POST = withAuth(async ({ req, ctx }) => {
  const raw = await req.json().catch(() => { throw new ValidationError('invalid_json'); });
  const input = beneficiaryCreateSchema.parse(raw);

  const row = await createBeneficiaryService(ctx, input);
  return json(row, 201);
});
