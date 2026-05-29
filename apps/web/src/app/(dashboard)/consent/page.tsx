import { buildContext } from '@/server/http/context';
import { getSystemConsentStyle, getSystemBranding } from '@/server/services/system-settings.service';
import { ConsentClient } from './consent-client';

export default async function ConsentPage({
  searchParams,
}: {
  searchParams: Promise<{ next?: string }>;
}) {
  const { next } = await searchParams;
  const destination = next?.startsWith('/') ? next : '/';

  const ctx = buildContext({ ip: 'system' });
  const [style, branding] = await Promise.all([
    getSystemConsentStyle(ctx).catch(() => null),
    getSystemBranding(ctx).catch(() => null),
  ]);

  return (
    <main style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '24px 16px' }}>
      <ConsentClient next={destination} style={style} brandingLogoV={branding?.logoV ?? null} />
    </main>
  );
}
