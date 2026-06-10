import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { noteBulkPositionSchema } from '@/server/http/schemas/beneficiary-note';
import { bulkPositionService } from '@/server/services/beneficiary-note.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// N9: persist many note positions in a single transaction (coalesced drag).
export const POST = withAuth<{ id: string }>(async ({ req, ctx, params }) => {
  const raw = await req.json().catch(() => { throw new ValidationError('invalid_json'); });
  const input = noteBulkPositionSchema.parse(raw);
  const rows = await bulkPositionService(ctx, params.id, input);
  return json({ rows });
});
