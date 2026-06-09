// Authenticated portal layout — verifies the access token, redirects to login
// if missing, and redirects to onboarding if not yet completed.
// The PortalShell is rendered here for all authenticated app routes; the
// /portal/onboarding segment overrides with its own full-screen layout.
import type { ReactNode } from 'react';
import { cookies, headers } from 'next/headers';
import { redirect } from 'next/navigation';
import { PORTAL_COOKIE_NAMES } from '@/server/auth/portal-cookies';
import { verifyPortalAccessToken } from '@/server/auth/portal-jwt';
import { prisma } from '@/server/prisma';
import { PortalShell } from '@/components/portal/PortalShell';
import { QueryProvider } from '@/components/QueryProvider';

export const dynamic = 'force-dynamic';

export default async function PortalAppLayout({ children }: { children: ReactNode }) {
  const cookieStore = await cookies();
  const headersList = await headers();
  const pathname = headersList.get('x-pathname') ?? headersList.get('referer') ?? '';

  const token = cookieStore.get(PORTAL_COOKIE_NAMES.access)?.value;
  if (!token) {
    redirect('/portal/login');
  }

  let beneficiaryId: string;
  try {
    const claims = await verifyPortalAccessToken(token);
    beneficiaryId = claims.beneficiaryId;
  } catch {
    redirect('/portal/login');
  }

  // Check onboarding status — only query when not already on the onboarding route.
  const isOnboarding = pathname.includes('/portal/onboarding');

  if (!isOnboarding) {
    const row = await prisma.beneficiary.findFirst({
      where: { id: beneficiaryId, softDelete: false },
      select: { onboardingCompletedAt: true },
    });

    if (!row?.onboardingCompletedAt) {
      redirect('/portal/onboarding');
    }
  }

  // For the onboarding route: provide QueryProvider but skip the shell so the
  // full-screen wizard layout from onboarding/layout.tsx is unobstructed.
  if (isOnboarding) {
    return <QueryProvider>{children}</QueryProvider>;
  }

  return (
    <QueryProvider>
      <PortalShell>{children}</PortalShell>
    </QueryProvider>
  );
}
