import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { withAuth } from '@/server/http/with-auth';
import { librarySuggestSchema } from '@/server/http/schemas/library';
import { suggestMetadata } from '@/server/services/library.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Per-user AI rate limiting + token cost logging are enforced inside
// `suggestMetadata` (shared AI budget via `checkAiUserRate`).
export const POST = withAuth(async ({ req, ctx, claims }) => {
  const raw = await req.json().catch(() => { throw new ValidationError('invalid_json'); });
  const input = librarySuggestSchema.parse(raw);
  return json(await suggestMetadata(ctx, claims.roles, input));
});
