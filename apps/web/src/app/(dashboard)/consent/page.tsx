import { redirect } from 'next/navigation';
import { buildContext } from '@/server/http/context';
import { getActiveStaffAgreementService } from '@/server/services/consent.service';
import { getSystemBranding } from '@/server/services/system-settings.service';
import { ConsentClient } from './consent-client';

// Staff consent gate. Content comes from the active staff agreement; branding
// comes from the global branding system (the legacy consent_style is gone).
export default async function ConsentPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const { next } = await searchParams;
  const destination = next?.startsWith('/') ? next : '/';

  const ctx = buildContext({ ip: 'system' });
  const agreement = await getActiveStaffAgreementService(ctx).catch(() => null);
  // Nothing to accept (no active staff agreement) → don't trap the user.
  if (!agreement || agreement.translations.length === 0) redirect(destination);

  const branding = await getSystemBranding(ctx).catch(() => null);
  const dto = {
    versionId: agreement.versionId,
    translations: agreement.translations.map((tr) => ({
      lang: tr.lang,
      title: tr.title,
      content: tr.content,
      defaultLang: tr.defaultLang,
    })),
  };

  return <ConsentClient next={destination} agreement={dto} brandingLogoV={branding?.logoV ?? null} />;
}
