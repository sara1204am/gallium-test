import { getTranslations } from 'next-intl/server';
import { APP_VERSION, BUILD_DATE, GIT_COMMIT } from '@/lib/version.generated';
import { buildContext } from '@/server/http/context';
import { getSystemBranding } from '@/server/services/system-settings.service';
import { SUPPORTED_LOCALE_COUNT } from './data';
import { AboutHero } from './_components/AboutHero';
import { PlatformFacts } from './_components/PlatformFacts';
import { TechStack } from './_components/TechStack';
import { Capabilities } from './_components/Capabilities';
import { TeamSection } from './_components/TeamSection';
import { AboutLinks } from './_components/AboutLinks';

export default async function AboutPage() {
  // getTranslations is awaited to keep this a fully server-rendered page even
  // though the sections own their own copy; it primes the next-intl context.
  await getTranslations('dashboardPages.settings');

  const ctx = buildContext({ ip: 'system' });
  const branding = await getSystemBranding(ctx).catch(() => null);
  const platformName = branding?.platformName ?? 'Gallium';
  const logoUrl = branding?.logoV ?? branding?.logoH ?? null;

  const environment = process.env.NODE_ENV ?? 'development';
  const year = new Date().getFullYear();

  return (
    <div className="flex flex-col gap-6">
      <style>{`@keyframes gAboutIn { from { opacity:0; transform: translateY(10px);} to {opacity:1; transform:none;} }`}</style>

      <div style={{ animation: 'gAboutIn .5s var(--g-ease) both', animationDelay: '0ms' }}>
        <AboutHero
          platformName={platformName}
          logoUrl={logoUrl}
          version={APP_VERSION}
          environment={environment}
        />
      </div>

      <div style={{ animation: 'gAboutIn .5s var(--g-ease) both', animationDelay: '70ms' }}>
        <PlatformFacts
          version={APP_VERSION}
          buildDate={BUILD_DATE}
          commit={GIT_COMMIT}
          environment={environment}
          languageCount={SUPPORTED_LOCALE_COUNT}
        />
      </div>

      <div style={{ animation: 'gAboutIn .5s var(--g-ease) both', animationDelay: '140ms' }}>
        <TechStack />
      </div>

      <div style={{ animation: 'gAboutIn .5s var(--g-ease) both', animationDelay: '210ms' }}>
        <Capabilities />
      </div>

      <div style={{ animation: 'gAboutIn .5s var(--g-ease) both', animationDelay: '280ms' }}>
        <TeamSection />
      </div>

      <div style={{ animation: 'gAboutIn .5s var(--g-ease) both', animationDelay: '350ms' }}>
        <AboutLinks version={APP_VERSION} platformName={platformName} year={year} />
      </div>
    </div>
  );
}
