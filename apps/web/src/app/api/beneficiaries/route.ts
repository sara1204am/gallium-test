import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { beneficiaryCreateSchema, beneficiaryListQuerySchema } from '@/server/http/schemas/beneficiary';
import {
  createBeneficiaryService,
  listBeneficiariesService,
} from '@/server/services/beneficiary.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth(async ({ req, ctx }) => {
  const raw = Object.fromEntries(req.nextUrl.searchParams);
  const query = beneficiaryListQuerySchema.parse(raw);

  let sort: { field: string; dir: 'asc' | 'desc' } | undefined;
  if (query.sort) {
    const [field, dir] = query.sort.split(':');
    sort = { field: field ?? 'createdAt', dir: (dir ?? 'desc') as 'asc' | 'desc' };
  }

  const result = await listBeneficiariesService(ctx, {
    cursor: query.cursor,
    limit: query.limit,
    sort,
    filters: {
      search: query.search,
      status: query.status,
      officeId: query.officeId,
      genderCt: query.genderCt,
    },
  });

  return json(result);
});

export const POST = withAuth(async ({ req, ctx }) => {
  const raw = await req.json().catch(() => { throw new ValidationError('invalid_json'); });
  const input = beneficiaryCreateSchema.parse(raw);

  const row = await createBeneficiaryService(ctx, input);
  return json(row, 201);
});
