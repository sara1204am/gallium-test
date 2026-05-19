import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { withAuth } from '@/server/http/with-auth';
import { passkeyRegisterFinishSchema } from '@/server/http/schemas/passkey';
import { finishRegistrationForUser } from '@/server/services/passkey.service';
import type { RegistrationResponseJSON } from '@simplewebauthn/types';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth(async ({ req, ctx, claims }) => {
  const raw = await req.json().catch(() => {
    throw new ValidationError('invalid_json');
  });
  const input = passkeyRegisterFinishSchema.parse(raw);

  const result = await finishRegistrationForUser(
    ctx,
    claims.sub,
    input.response as unknown as RegistrationResponseJSON,
    input.nickname,
  );
  return json(result);
});
