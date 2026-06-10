import { ZodError } from 'zod';
import { json, fromHttpError } from '@/server/http/response';
import { ValidationError } from '@/server/http/errors';
import { withPortalAuth } from '@/server/http/with-portal-auth';
import { updateProfileSchema } from '@ga10/shared';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

// PATCH /api/portal/profile — update self-editable profile fields.
// beneficiaryId is always from the JWT; never from the body.
export const PATCH = withPortalAuth(async ({ req, ctx, claims }) => {
  try {
    const raw = await req.json().catch(() => { throw new ValidationError('invalid_json'); });
    const input = updateProfileSchema.parse(raw);

    // Inline — thin enough: no business logic beyond allowed-field whitelist (Zod).
    const updated = await ctx.prisma.beneficiary.update({
      where: { id: claims.beneficiaryId },
      data: {
        phone: input.phone !== undefined ? (input.phone || null) : undefined,
        preferredLanguage: input.preferredLanguage,
        timezone: input.timezone,
        occupation: input.occupation,
        maritalStatusCt: input.maritalStatusCt,
        educationLevelCt: input.educationLevelCt,
        addressStreet: input.addressStreet,
        addressCity: input.addressCity,
        addressState: input.addressState,
        addressPostalCode: input.addressPostalCode,
        addressCountryCt: input.addressCountryCt,
      },
      select: {
        id: true,
        firstName: true,
        lastName: true,
        email: true,
        phone: true,
        preferredLanguage: true,
        timezone: true,
        occupation: true,
        maritalStatusCt: true,
        educationLevelCt: true,
        addressStreet: true,
        addressCity: true,
        addressState: true,
        addressPostalCode: true,
        addressCountryCt: true,
      },
    });

    return json({ profile: updated });
  } catch (e) {
    if (e instanceof ZodError) return fromHttpError(new ValidationError(e.flatten()));
    throw e;
  }
});
