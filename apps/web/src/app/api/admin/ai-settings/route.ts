import { withAuth } from '@/server/http/with-auth';
import { json } from '@/server/http/response';
import { ValidationError, ForbiddenError } from '@/server/http/errors';
import { aiSettingToggleSchema } from '@/server/http/schemas/ai-settings';
import {
  listAiSettings,
  upsertAiSetting,
  deleteAiSetting,
} from '@/server/repositories/office-ai-settings.repository';
import { redis } from '@/server/redis';

export const AI_SETTINGS_CHANNEL = 'ai_settings:updated';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// GET /api/admin/ai-settings?officeId=<id>   (omit for global view, null for global settings)
export const GET = withAuth(async ({ req, ctx, claims }) => {
  if (!claims.roles.includes('admin') && !claims.roles.includes('super_admin')) {
    throw new ForbiddenError();
  }
  const officeIdParam = req.nextUrl.searchParams.get('officeId');
  const officeId = officeIdParam === '' || officeIdParam === null ? null : officeIdParam;
  const settings = await listAiSettings(ctx.prisma, officeId);
  return json(settings);
});

// PUT /api/admin/ai-settings  — toggle a capability
export const PUT = withAuth(async ({ req, ctx, claims }) => {
  if (!claims.roles.includes('admin') && !claims.roles.includes('super_admin')) {
    throw new ForbiddenError();
  }
  const body = aiSettingToggleSchema.parse(
    await req.json().catch(() => { throw new ValidationError('invalid_json'); }),
  );
  // Only super_admin can touch global settings (officeId = null)
  if (body.officeId === null || body.officeId === undefined) {
    if (!claims.roles.includes('super_admin')) throw new ForbiddenError();
  }
  const officeId = body.officeId ?? null;
  const setting = await upsertAiSetting(
    ctx.prisma,
    officeId,
    body.capKey,
    body.enabled,
    claims.sub,
  );
  // Notify subscribed SSE clients so UI refreshes within 3 s.
  void redis.publish(AI_SETTINGS_CHANNEL, JSON.stringify({ officeId, capKey: body.capKey }));
  return json(setting);
});

// DELETE /api/admin/ai-settings — reset a capability to default
export const DELETE = withAuth(async ({ req, ctx, claims }) => {
  if (!claims.roles.includes('admin') && !claims.roles.includes('super_admin')) {
    throw new ForbiddenError();
  }
  const body = aiSettingToggleSchema
    .pick({ capKey: true, officeId: true })
    .parse(await req.json().catch(() => { throw new ValidationError('invalid_json'); }));
  if (!body.officeId && !claims.roles.includes('super_admin')) throw new ForbiddenError();
  const officeId = body.officeId ?? null;
  await deleteAiSetting(ctx.prisma, officeId, body.capKey);
  void redis.publish(AI_SETTINGS_CHANNEL, JSON.stringify({ officeId, capKey: body.capKey }));
  return json({ ok: true });
});
