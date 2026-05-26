// GET /api/forms/[id] — a single published form's schema + metadata.
import { json } from '@/server/http/response';
import { withAuth } from '@/server/http/with-auth';
import { get } from '@/server/services/form.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth<{ id: string }>(async ({ ctx, params }) => {
  const { id } = params;
  return json(await get(ctx, id));
});
