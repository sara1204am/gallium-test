import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { officeMoveSchema } from '@/server/http/schemas/office';
import { moveOfficeService } from '@/server/services/office.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const PUT = withAuth<{ id: string }>(async ({ req, ctx, params }) => {
  const { id } = params;
  const raw = await req.json().catch(() => { throw new ValidationError('invalid_json'); });
  const { parentId } = officeMoveSchema.parse(raw);
  const row = await moveOfficeService(ctx, id, parentId);
  return json(row);
});
