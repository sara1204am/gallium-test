import { setPreferenceSchema } from '@/server/http/schemas/user';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { withAuth } from '@/server/http/with-auth';
import { setUserPreference } from '@/server/services/user-profile.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth(async ({ req, ctx, claims }) => {
  const raw = await req.json().catch(() => {
    throw new ValidationError('invalid_json');
  });
  const { type, value } = setPreferenceSchema.parse(raw);
  await setUserPreference(ctx, claims.sub, type, value);
  return json({ ok: true });
});
