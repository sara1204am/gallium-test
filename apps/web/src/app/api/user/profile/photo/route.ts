import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { withAuth } from '@/server/http/with-auth';
import { updateProfilePhoto, deleteProfilePhoto } from '@/server/services/user-profile.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withAuth(async ({ req, ctx, claims }) => {
  const formData = await req.formData();
  const file = formData.get('file');

  if (!file || typeof file === 'string') {
    throw new ValidationError('file_required');
  }

  const profileImage = await updateProfilePhoto(ctx, claims.sub, file);
  return json({ profileImage });
});

export const DELETE = withAuth(async ({ ctx, claims }) => {
  await deleteProfilePhoto(ctx, claims.sub);
  return json({ ok: true });
});
