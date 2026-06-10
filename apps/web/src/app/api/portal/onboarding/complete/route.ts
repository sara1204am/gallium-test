// POST /api/portal/onboarding/complete
// Saves profile + address + emergency contacts, then stamps onboardingCompletedAt.
// beneficiaryId is ALWAYS sourced from the JWT claim — never from the body.
import { NextResponse } from 'next/server';
import { withPortalAuth } from '@/server/http/with-portal-auth';
import { onboardingCompleteSchema } from '@ga10/shared/schemas/portal';
import { json } from '@/server/http/response';
import { prisma } from '@/server/prisma';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export const POST = withPortalAuth(async ({ req, claims }) => {
  const body: unknown = await req.json();
  const input = onboardingCompleteSchema.parse(body);

  const beneficiaryId = claims.beneficiaryId;

  await prisma.$transaction(async (tx) => {
    // 1. Update the beneficiary profile / address / preferences.
    await tx.beneficiary.update({
      where: { id: beneficiaryId },
      data: {
        occupation: input.occupation ?? undefined,
        preferredLanguage: input.preferredLanguage ?? undefined,
        timezone: input.timezone ?? undefined,
        addressStreet: input.addressStreet,
        addressCity: input.addressCity ?? undefined,
        addressState: input.addressState ?? undefined,
        addressPostalCode: input.addressPostalCode ?? undefined,
        addressCountryCt: input.addressCountryCt ?? undefined,
        onboardingCompletedAt: new Date(),
        updatedAt: Date.now(),
      },
    });

    // 2. Replace all emergency contacts (delete + recreate is the simplest
    //    and safest approach for an onboarding wizard where ordering matters).
    await tx.portal_emergency_contact.deleteMany({ where: { beneficiaryId } });

    if (input.emergencyContacts.length > 0) {
      await tx.portal_emergency_contact.createMany({
        data: input.emergencyContacts.map((c, i) => ({
          beneficiaryId,
          name: c.name,
          relation: c.relation,
          phone: c.phone,
          email: c.email || null,
          sortOrder: i,
          updatedAt: Date.now(),
        })),
      });
    }
  });

  return json({ ok: true });
}, { csrf: true });
