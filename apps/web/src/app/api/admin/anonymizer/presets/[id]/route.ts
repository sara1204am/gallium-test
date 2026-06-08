import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import {
  deletePresetService,
  getPresetService,
  updatePresetService,
} from '@/server/services/anonymizer-preset.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth<{ id: string }>(
  async ({ ctx, params }) => {
    return json(await getPresetService(ctx, params.id));
  },
  { csrf: false },
);

export const PATCH = withAuth<{ id: string }>(async ({ req, ctx, params }) => {
  const raw = await req.json().catch(() => {
    throw new ValidationError('invalid_json');
  });
  return json(await updatePresetService(ctx, params.id, raw));
});

export const DELETE = withAuth<{ id: string }>(async ({ ctx, params }) => {
  return json(await deletePresetService(ctx, params.id));
});
