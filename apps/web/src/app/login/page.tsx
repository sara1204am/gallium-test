import { Suspense } from 'react';
import { getTranslations } from 'next-intl/server';
import Link from 'next/link';
import { buildContext } from '@/server/http/context';
import { getSystemLoginConfig, getSystemBranding } from '@/server/services/system-settings.service';
import { LoginForm } from './login-form';
import { LanguageSelector } from '@/components/LanguageSelector';
import { SplitLeft } from './login-shell-layouts/SplitLeft';
import { SplitRight } from './login-shell-layouts/SplitRight';
import { FullBgModal } from './login-shell-layouts/FullBgModal';
import { SolidColorModal } from './login-shell-layouts/SolidColorModal';
import { PresetLogoMark } from '@/components/PresetLogoMark';

// Suspense wrapper is required because LoginForm reads `useSearchParams()`,
// which Next 15 forbids at the top of a prerendered page.
export default async function LoginPage() {
  const t = await getTranslations('accessPages');
  const ctx = buildContext({ ip: 'system' });
  const [login, branding] = await Promise.all([
    getSystemLoginConfig(ctx).catch(() => null),
    getSystemBranding(ctx).catch(() => null),
  ]);

  const layoutId = login?.layout ?? null;
  const hasImages = (login?.imageUrls?.length ?? 0) > 0;
  const hasSolidConfig = layoutId === 'solid-color-modal';

  // Fall back to organic-blobs layout when no config or no images & no solid color
  const useCustomLayout = login !== null && (hasImages || hasSolidConfig);

  const platformName = branding?.platformName ?? 'Gallium';

  const layoutProps = {
    imageUrls: login?.imageUrls ?? [],
    overlayText: login?.overlayText ?? '',
    solidColor: login?.solidColor ?? '#2563eb',
    brandingLogoH: branding?.logoH ?? null,
    brandingPreset: (branding?.preset ?? null) as
      | 'filled'
      | 'outline'
      | 'gradient'
      | 'mono'
      | 'rounded'
      | 'sharp'
      | null,
    platformName,
  };

  const languageSelector = (
    <div className="fixed top-4 right-4 z-50">
      <LanguageSelector />
    </div>
  );

  const formContent = (
    <Suspense fallback={<p className="text-sm text-[var(--color-muted)]">{t('login.loading')}</p>}>
      <LoginForm />
    </Suspense>
  );

  const beneficiaryLink = (
    <div className="text-center mt-6">
      <Link
        href="/portal/login"
        className="inline-flex items-center gap-1.5 text-sm text-[var(--color-muted)] transition-colors duration-200 focus:outline-none focus:ring-2 focus:ring-[var(--color-primary)] rounded-md px-2 py-1"
      >
        <span>Are you a beneficiary?</span>
        <span className="text-[var(--color-primary)] font-bold hover:underline inline-flex items-center gap-1">
          Sign in here <span>→</span>
        </span>
      </Link>
    </div>
  );

  if (useCustomLayout) {
    const inner = (
      <>
        {languageSelector}
        {formContent}
        {beneficiaryLink}
      </>
    );

    if (layoutId === 'split-left') return <SplitLeft {...layoutProps}>{inner}</SplitLeft>;
    if (layoutId === 'fullbg-modal') return <FullBgModal {...layoutProps}>{inner}</FullBgModal>;
    if (layoutId === 'solid-color-modal') return <SolidColorModal {...layoutProps}>{inner}</SolidColorModal>;
    // split-right (default layout)
    return <SplitRight {...layoutProps}>{inner}</SplitRight>;
  }

  // Organic-blobs fallback (original layout)
  return (
    <div className="min-h-screen bg-[var(--color-bg)] flex items-center justify-center p-6 relative overflow-hidden text-[var(--color-fg)]">
      {/* Keyframes for organic blob animations (more perceptible) */}
      <style>{`
        @keyframes morphBlob1 {
          0%, 100% { border-radius: 62% 38% 46% 54% / 60% 44% 56% 40%; }
          20%       { border-radius: 50% 55% 55% 40% / 55% 45% 55% 45%; }
          50%       { border-radius: 44% 56% 38% 62% / 64% 36% 62% 38%; }
          80%       { border-radius: 58% 42% 50% 50% / 45% 55% 45% 55%; }
        }
        @keyframes morphBlob2 {
          0%, 100% { border-radius: 38% 62% 54% 46% / 44% 56% 44% 56%; }
          20%       { border-radius: 55% 45% 48% 52% / 60% 40% 58% 42%; }
          50%       { border-radius: 46% 54% 62% 38% / 38% 62% 40% 60%; }
          80%       { border-radius: 62% 38% 52% 48% / 52% 48% 60% 40%; }
        }
        @keyframes floatUp {
          0%, 100% { transform: translateY(0px) translateX(0px); }
          33%       { transform: translateY(-20px) translateX(12px); }
          66%       { transform: translateY(-10px) translateX(-12px); }
        }
        @keyframes floatDown {
          0%, 100% { transform: translateY(0px) translateX(0px); }
          33%       { transform: translateY(20px) translateX(-12px); }
          66%       { transform: translateY(30px) translateX(12px); }
        }
        @keyframes dotPulse {
          0%, 100% { opacity: 0.08; }
          50%       { opacity: 0.30; }
        }
        @keyframes dotPulse2 {
          0%, 100% { opacity: 0.08; }
          50%       { opacity: 0.28; }
        }
      `}</style>
      {/* Organic flowing wave blobs — blue left, warm peach right */}
      <div className="absolute inset-0 pointer-events-none select-none overflow-hidden">
        {/* Left blue flowing blob — morphs shape + floats (enhanced) */}
        <div
          className="absolute -left-[20%] -top-[30%] w-[65%] h-[100%] opacity-70 dark:opacity-50"
          style={{
            background: 'var(--color-primary)',
            borderRadius: '62% 38% 46% 54% / 60% 44% 56% 40%',
            filter: 'blur(64px) brightness(1.4)',
            animation: 'morphBlob1 4s ease-in-out infinite, floatUp 3s ease-in-out infinite',
          }}
        />
        {/* Right warm peach/coral flowing blob — morphs + floats offset (enhanced) */}
        <div
          className="absolute -right-[18%] -bottom-[25%] w-[60%] h-[90%] opacity-65 dark:opacity-45"
          style={{
            background: 'linear-gradient(140deg, #FFB3A0 0%, #FF8FA3 45%, #FFC8B0 100%)',
            borderRadius: '38% 62% 54% 46% / 44% 56% 44% 56%',
            filter: 'blur(72px) brightness(1.4)',
            animation: 'morphBlob2 4s ease-in-out infinite, floatDown 3s ease-in-out infinite',
          }}
        />
        {/* Subtle dot grid — left edge, breathing pulse (enhanced) */}
        <div
          className="absolute left-8 top-1/4 w-48 h-64"
          style={{
            backgroundImage: 'radial-gradient(circle, var(--color-primary) 1.5px, transparent 1.5px)',
            backgroundSize: '20px 20px',
            animation: 'dotPulse 4s ease-in-out infinite',
          }}
        />
        {/* Subtle dot grid — right edge, breathing pulse offset (enhanced) */}
        <div
          className="absolute right-8 bottom-1/4 w-48 h-64"
          style={{
            backgroundImage: 'radial-gradient(circle, #FF8FA3 1.5px, transparent 1.5px)',
            backgroundSize: '20px 20px',
            animation: 'dotPulse2 5s ease-in-out infinite 1s',
          }}
        />
      </div>

      {/* Language selector — top-right corner, outside the card */}
      <div className="fixed top-4 right-4 z-50">
        <LanguageSelector />
      </div>

      <div className="w-full max-w-[400px] relative z-10">
        <div className="text-center mb-8">
          {branding?.logoH ? (
            <img
              src={branding.logoH}
              alt={platformName}
              className="mx-auto"
              style={{ maxHeight: 56, marginBottom: 0 }}
            />
          ) : layoutProps.brandingPreset ? (
            <div className="flex items-center justify-center gap-3">
              <PresetLogoMark preset={layoutProps.brandingPreset} size={56} letter={platformName.charAt(0).toUpperCase()} />
              <h1 className="text-4xl font-extrabold" style={{ color: 'var(--color-fg)' }}>{platformName}</h1>
            </div>
          ) : (
            <h1 className="text-4xl font-extrabold bg-gradient-to-r from-[var(--color-primary)] to-[#bfdbfe] bg-clip-text text-transparent drop-shadow-[0_2px_3px_rgba(0,0,0,0.08)]" style={{ textShadow: '0 1px 2px rgba(0,0,0,0.15)' }}>{platformName}</h1>
          )}
          <p className="mt-3 text-sm text-[var(--color-muted)]">
            {t('login.subtitle')}
          </p>
        </div>

        <div className="bg-white dark:bg-[var(--color-surface)] rounded-2xl border border-[var(--color-border)] p-8 transition-all duration-300" style={{ boxShadow: '0 4px 48px rgba(0,0,0,0.09), 0 1px 6px rgba(0,0,0,0.05)' }}>
          {formContent}
        </div>

        {/* Beneficiary portal link — matches image */}
        {beneficiaryLink}
      </div>
    </div>
  );
}
