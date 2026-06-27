import type { ReactNode } from 'react';
import { getTranslations } from 'next-intl/server';
import { buildContext } from '@/server/http/context';
import { getSystemLoginConfig, getSystemBranding } from '@/server/services/system-settings.service';
import { LanguageSelector } from '@/components/LanguageSelector';
import { AuthShell, type AuthLayout, BrandPanel, LoginConfigProvider } from '@/components/auth';
import { DEFAULT_LOGIN_FLAGS } from '@/server/system-settings/constants';
import { BUNDLE_VERSION } from '@/lib/api/version';

const LAYOUTS: AuthLayout[] = ['split-right', 'split-left', 'fullbg-modal', 'solid-color-modal'];

interface AuthScreenProps {
  backLink?: ReactNode;
  stepIndicator?: ReactNode;
  banner?: ReactNode;
  children: ReactNode;
}

/**
 * Server wrapper shared by all four auth routes. Resolves the shell layout +
 * branding from system settings (so the admin's configured login layout and
 * logo apply consistently across login/signup/forgot/reset, per the spec), and
 * composes the prototype's gradient `BrandPanel` (or the admin login image when
 * one is configured). The previous organic-blobs fallback is superseded by this
 * brand panel.
 */
export async function AuthScreen({ backLink, stepIndicator, banner, children }: AuthScreenProps) {
  const t = await getTranslations('accessPages');
  const ctx = buildContext({ ip: 'system' });
  const [login, branding] = await Promise.all([
    getSystemLoginConfig(ctx).catch(() => null),
    getSystemBranding(ctx).catch(() => null),
  ]);

  const configuredLayout = login?.layout as AuthLayout | undefined;
  const layout: AuthLayout = configuredLayout && LAYOUTS.includes(configuredLayout) ? configuredLayout : 'split-right';
  const platformName = branding?.platformName ?? 'Gallium';
  const imageUrl = login?.imageUrls?.[0] ?? null;
  const overlayText = login?.overlayText ?? null;
  const flags = {
    showPasskey: login?.showPasskey ?? DEFAULT_LOGIN_FLAGS.showPasskey,
    showForgot: login?.showForgot ?? DEFAULT_LOGIN_FLAGS.showForgot,
    showRemember: login?.showRemember ?? DEFAULT_LOGIN_FLAGS.showRemember,
    showBeneficiary: login?.showBeneficiary ?? DEFAULT_LOGIN_FLAGS.showBeneficiary,
  };

  const brandPanel = (
    <BrandPanel
      monogram={platformName.charAt(0).toUpperCase()}
      pill={t('brandPanel.pill')}
      headline={t('brandPanel.headline')}
      sub={t('brandPanel.sub')}
      stats={[
        { value: t('brandPanel.stat1Value'), label: t('brandPanel.stat1Label') },
        { value: t('brandPanel.stat2Value'), label: t('brandPanel.stat2Label') },
        { value: t('brandPanel.stat3Value'), label: t('brandPanel.stat3Label') },
      ]}
      imageUrl={imageUrl}
      overlayText={overlayText}
    />
  );

  return (
    <AuthShell
      layout={layout}
      brandName={platformName}
      brandSub={t('brandPanel.staffWorkspace')}
      brandLogoUrl={branding?.logoH ?? null}
      languageSelector={<LanguageSelector />}
      backLink={backLink}
      stepIndicator={stepIndicator}
      banner={banner}
      brandPanel={brandPanel}
      solidColor={login?.solidColor ?? '#2563eb'}
      backgroundImageUrl={imageUrl}
      overlayText={overlayText}
      versionLabel={t('version', { version: BUNDLE_VERSION })}
    >
      <LoginConfigProvider flags={flags}>{children}</LoginConfigProvider>
    </AuthShell>
  );
}
