import { ZodError } from 'zod';
import { json, fromHttpError } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { withPortalAuth } from '@/server/http/with-portal-auth';
import { settingsNotificationsSchema } from '@ga10/shared';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// PATCH /api/portal/settings/notifications — store notification preferences.
// TODO: The beneficiary model has no dedicated notification-prefs columns yet.
// Persisting via objectField (JSON escape-hatch on beneficiary) for now;
// Phase 7 will add typed columns if/when these prefs drive actual notifications.
export const PATCH = withPortalAuth(async ({ req, ctx, claims }) => {
  try {
    const raw = await req.json().catch(() => { throw new ValidationError('invalid_json'); });
    const input = settingsNotificationsSchema.parse(raw);

    // Store prefs in objectField until dedicated columns land (Phase 7).
    const current = await ctx.prisma.beneficiary.findFirst({
      where: { id: claims.beneficiaryId },
      select: { objectField: true },
    });
    const currentObj = (current?.objectField as Record<string, unknown> | null) ?? {};
    await ctx.prisma.beneficiary.update({
      where: { id: claims.beneficiaryId },
      data: {
        objectField: {
          ...currentObj,
          notificationPrefs: {
            formAssigned: input.formAssigned,
            docApproved: input.docApproved,
            docNeedsAttention: input.docNeedsAttention,
            ticketReplied: input.ticketReplied,
            announcements: input.announcements,
          },
        },
      },
    });

    return json({ ok: true });
  } catch (e) {
    if (e instanceof ZodError) return fromHttpError(new ValidationError(e.flatten()));
    throw e;
  }
});
