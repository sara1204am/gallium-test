import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { officeUpdateSchema } from '@/server/http/schemas/office';
import {
  deleteOfficeService,
  getOfficeService,
  updateOfficeService,
} from '@/server/services/office.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth<{ id: string }>(async ({ ctx, params }) => {
  const { id } = params;
  const row = await getOfficeService(ctx, id);
  return json(row);
});

export const PUT = withAuth<{ id: string }>(async ({ req, ctx, params }) => {
  const { id } = params;
  const raw = await req.json().catch(() => { throw new ValidationError('invalid_json'); });
  const input = officeUpdateSchema.parse(raw);
  const row = await updateOfficeService(ctx, id, input);
  return json(row);
});

export const DELETE = withAuth<{ id: string }>(async ({ ctx, params }) => {
  const { id } = params;
  await deleteOfficeService(ctx, id);
  return json({ ok: true });
});
