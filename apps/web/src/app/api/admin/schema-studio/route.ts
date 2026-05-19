// /api/admin/schema-studio — list drafts (GET) + create new draft (POST).
// All endpoints are 403 outside NODE_ENV=development; the service enforces it.
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { createDraftSchema } from '@/server/http/schemas/schema-studio';
import { createDraft, listDrafts } from '@/server/services/schema-studio.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth(async ({ ctx, claims }) => {
  return json({ drafts: await listDrafts(ctx, claims.roles) });
}, { csrf: false });

export const POST = withAuth(async ({ req, ctx, claims }) => {
  const raw = await req.json().catch(() => { throw new ValidationError('invalid_json'); });
  const input = createDraftSchema.parse(raw);
  const result = await createDraft(ctx, claims.roles, input);
  return json(result, 201);
});
