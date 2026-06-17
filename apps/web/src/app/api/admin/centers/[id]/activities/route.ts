import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { activitiesByCenterService } from '@/server/services/org-picker.service';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// Picker read-only: actividades ofrecidas en un centro (join center→service→activity).
export const GET = withAuth<{ id: string }>(async ({ req, ctx, params }) => {
  const uiLang = req.nextUrl.searchParams.get('lang') ?? 'en';
  return json(await activitiesByCenterService(ctx, params.id, uiLang));
});
