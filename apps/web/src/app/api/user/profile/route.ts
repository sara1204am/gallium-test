import { updateProfileSchema } from '@/server/http/schemas/user';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { withAuth } from '@/server/http/with-auth';
import { getUserProfile, updateProfile } from '@/server/services/user-profile.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth(async ({ ctx, claims }) => {
  const profile = await getUserProfile(ctx, claims.sub);
  return json(profile);
});

export const PATCH = withAuth(async ({ req, ctx, claims }) => {
  const raw = await req.json().catch(() => {
    throw new ValidationError('invalid_json');
  });
  const input = updateProfileSchema.parse(raw);
  await updateProfile(ctx, claims.sub, input);
  return json({ ok: true });
});
