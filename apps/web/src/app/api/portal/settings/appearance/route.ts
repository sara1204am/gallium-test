import { ZodError } from 'zod';
import { json, fromHttpError } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { withPortalAuth } from '@/server/http/with-portal-auth';
import { settingsAppearanceSchema } from '@ga10/shared';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// PATCH /api/portal/settings/appearance — persist theme + preferredLanguage.
export const PATCH = withPortalAuth(async ({ req, ctx, claims }) => {
  try {
    const raw = await req.json().catch(() => { throw new ValidationError('invalid_json'); });
    const input = settingsAppearanceSchema.parse(raw);

    // theme is a client-side preference stored in localStorage; persisting it
    // server-side is a convenience back-up on new devices. The beneficiary model
    // does not have a `theme` column yet, so we store only the language/timezone
    // that have DB columns and ignore the theme field at the DB layer.
    // TODO: add beneficiary.theme column if server persistence is required.
    await ctx.prisma.beneficiary.update({
      where: { id: claims.beneficiaryId },
      data: {
        preferredLanguage: input.preferredLanguage,
        timezone: input.timezone,
      },
    });

    return json({ ok: true });
  } catch (e) {
    if (e instanceof ZodError) return fromHttpError(new ValidationError(e.flatten()));
    throw e;
  }
});
