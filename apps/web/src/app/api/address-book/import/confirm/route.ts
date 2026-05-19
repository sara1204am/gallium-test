import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { importConfirmSchema } from '@/server/http/schemas/address-book';
import { importContactsService } from '@/server/services/address-book.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth(async ({ req, ctx, claims }) => {
  const raw = await req.json().catch(() => { throw new ValidationError('invalid_json'); });
  const input = importConfirmSchema.parse(raw);

  const result = await importContactsService(ctx, claims.roles, claims.sub, input);
  return json(result, 200);
});
