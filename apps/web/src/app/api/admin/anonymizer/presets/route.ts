import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { createPresetService, listPresetsService, previewService } from '@/server/services/anonymizer-preset.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withAuth(async ({ req, ctx }) => {
  const sp = req.nextUrl.searchParams;
  if (sp.get('preview') === '1') {
    return json(await previewService(ctx, { rule: sp.get('rule') ?? '' }));
  }
  return json(await listPresetsService(ctx));
});

export const POST = withAuth(async ({ req, ctx }) => {
  const raw = await req.json().catch(() => {
    throw new ValidationError('invalid_json');
  });
  return json(await createPresetService(ctx, raw), 201);
});
