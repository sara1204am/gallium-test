// POST /api/admin/standalone-forms/[id]/token — issue a single-use access token.
// The plaintext token is returned ONCE in the response; the DB stores only
// the SHA-256 hash.
import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { issueTokenSchema } from '@/server/http/schemas/standalone-forms';
import { issueAccessToken } from '@/server/services/standalone-forms.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth<{ id: string }>(async ({ req, ctx, claims, params }) => {
  const { id } = params;
  const raw = await req.json().catch(() => ({}));
  const input = issueTokenSchema.parse(raw);
  return json(await issueAccessToken(ctx, claims.roles, id, input), 201);
});
