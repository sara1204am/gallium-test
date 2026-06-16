import { json } from '@/server/http/response';
import { withAuth } from '@/server/http/with-auth';
import { UnauthorizedError } from '@/server/http/errors';
import {
  checkReauthRate,
  recordReauthFailure,
  resetReauthFailures,
} from '@/server/auth/rate-limit';
import { reauthSchema } from '@/server/http/schemas/reauth';
import { verifyReauth } from '@/server/services/reauth.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Step-up re-authentication for a sensitive action. withAuth enforces the
// session + CSRF (mutation). Rate-limited on a DEDICATED per-user bucket so a
// failed reauth never consumes the login lockout bucket (see rate-limit.ts).
export const POST = withAuth(async ({ ctx, req, claims }) => {
  const userId = claims.sub;

  // Pre-check lockout (does not consume a point).
  await checkReauthRate(userId);

  const raw = await req.json().catch(() => {
    throw new UnauthorizedError('invalid_json');
  });
  const input = reauthSchema.parse(raw);

  try {
    const result = await verifyReauth(ctx, userId, input);
    await resetReauthFailures(userId);
    return json(result);
  } catch (e) {
    // Only count genuine verification failures against the bucket — not a
    // malformed body (already parsed) or an infra error.
    if (e instanceof UnauthorizedError) {
      await recordReauthFailure(userId);
    }
    throw e;
  }
});
