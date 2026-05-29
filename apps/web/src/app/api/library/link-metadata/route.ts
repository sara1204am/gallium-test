import { json } from '@/server/http/response';
import { ValidationError, ForbiddenError } from '@/server/http/errors';
import { withAuth } from '@/server/http/with-auth';
import { checkAiUserRate } from '@/server/auth/rate-limit';
import { libraryLinkMetadataSchema } from '@/server/http/schemas/library';
import { fetchLinkMetadata } from '@/server/services/link-metadata';
import { enforce } from '@/server/auth/acl';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Fetch OG/title/favicon for an Add-link preview. The fetch is SSRF-guarded
// inside `fetchLinkMetadata` (scheme allowlist, private-IP block, no redirects,
// timeout, body cap). Reuses the per-user AI rate limiter to bound the
// server-side outbound fetch surface.
export const POST = withAuth(async ({ req, ctx, claims }) => {
  if (!(await enforce(claims.roles, 'library:*', 'write'))) {
    throw new ForbiddenError('library_write_denied');
  }
  await checkAiUserRate(claims.sub);

  const raw = await req.json().catch(() => { throw new ValidationError('invalid_json'); });
  const { url } = libraryLinkMetadataSchema.parse(raw);

  try {
    return json(await fetchLinkMetadata(url));
  } catch (err) {
    const msg = err instanceof Error ? err.message : 'invalid_url';
    if (msg === 'blocked_host' || msg === 'unsupported_scheme' || msg === 'invalid_url') {
      throw new ValidationError({ url: [msg] });
    }
    throw err;
  }
});
