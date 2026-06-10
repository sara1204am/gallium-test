import { json } from '@/server/http/response';
import { withPortalAuth } from '@/server/http/with-portal-auth';
import { getOwnBeneficiary } from '@/server/services/portal.service';
import { prisma } from '@/server/prisma';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const GET = withPortalAuth(async ({ ctx, claims }) => {
  // Fetch the v2 profile fields alongside the base DTO.
  const [me, profile] = await Promise.all([
    getOwnBeneficiary(ctx, claims),
    prisma.beneficiary.findFirst({
      where: { id: claims.beneficiaryId, softDelete: false },
      select: {
        phone: true,
        preferredLanguage: true,
        timezone: true,
        occupation: true,
        onboardingCompletedAt: true,
        emailVerified: true,
      },
    }),
  ]);
  return json({
    me: {
      ...me,
      phone: profile?.phone ?? null,
      preferredLanguage: profile?.preferredLanguage ?? null,
      timezone: profile?.timezone ?? null,
      occupation: profile?.occupation ?? null,
      onboardingCompletedAt: profile?.onboardingCompletedAt?.toISOString() ?? null,
      emailVerified: profile?.emailVerified ?? false,
    },
    otpVerified: claims.otpVerifiedAt > 0,
  });
}, { csrf: false });
