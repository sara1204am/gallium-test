import type { CSSProperties, ReactNode } from 'react';
import { BrandArt } from './BrandArt';
import { BrandLockup } from './BrandLockup';

export type AuthLayout = 'split-right' | 'split-left' | 'fullbg-modal' | 'solid-color-modal';

interface AuthShellProps {
  layout?: AuthLayout;
  brandName: string;
  brandSub?: string;
  brandLogoUrl?: string | null;
  /** The app's <LanguageSelector /> (client island) rendered in the top bar. */
  languageSelector?: ReactNode;
  backLink?: ReactNode;
  stepIndicator?: ReactNode;
  banner?: ReactNode;
  /** Side art for split layouts — usually <BrandPanel … />. */
  brandPanel?: ReactNode;
  /** Background color for the solid-color-modal layout (system setting). */
  solidColor?: string;
  /** Admin-configured login image — used as the full background in fullbg-modal. */
  backgroundImageUrl?: string | null;
  /** Admin overlay caption, shown over the background image when one is set. */
  overlayText?: string | null;
  /**
   * Static, pre-translated version label (e.g. "Version 1.2.3"). Rendered as a
   * small muted footer in every layout. Wired by the parent (AuthScreen) which
   * owns the translator; when absent nothing is shown.
   */
  versionLabel?: ReactNode;
  children: ReactNode;
}

/**
 * Shared shell wrapping every auth screen. Four layout variants share one
 * form-content block; only the frame changes. Ported from the prototype
 * `AuthShell`. RSC-safe — embeds client islands (form, language selector) as
 * children/props.
 */
export function AuthShell({
  layout = 'split-right',
  brandName,
  brandSub,
  brandLogoUrl,
  languageSelector,
  backLink,
  stepIndicator,
  banner,
  brandPanel,
  solidColor,
  backgroundImageUrl,
  overlayText,
  versionLabel,
  children,
}: AuthShellProps) {
  const versionFooter = versionLabel ? (
    <div style={{ marginTop: 12, fontSize: 12, opacity: 0.6, textAlign: 'center' }}>{versionLabel}</div>
  ) : null;

  const header = (
    <div className="auth-topbar">
      <BrandLockup name={brandName} sub={brandSub} logoUrl={brandLogoUrl} />
      {languageSelector}
    </div>
  );

  const content = (
    <div className="auth-content">
      {backLink && <div style={{ marginBottom: 18 }}>{backLink}</div>}
      {banner}
      {stepIndicator}
      {children}
    </div>
  );

  if (layout === 'fullbg-modal' || layout === 'solid-color-modal') {
    const solid = layout === 'solid-color-modal';
    const stageStyle: CSSProperties | undefined = solid && solidColor ? { background: solidColor } : undefined;
    return (
      <div className="auth-root auth-pagein">
        <div className={`auth-modal-stage${solid ? ' solid' : ''}`} style={stageStyle}>
          {!solid &&
            (backgroundImageUrl ? (
              <div className="auth-bg-art">
                {/* biome-ignore lint/performance/noImgElement: admin login images are arbitrary external URLs. */}
                <img
                  src={backgroundImageUrl}
                  alt=""
                  style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', objectFit: 'cover' }}
                />
                {overlayText && (
                  <div
                    style={{
                      position: 'absolute',
                      left: '50%',
                      bottom: '7%',
                      transform: 'translateX(-50%)',
                      maxWidth: '80%',
                      padding: 16,
                      background: 'rgba(0,0,0,0.48)',
                      backdropFilter: 'blur(6px)',
                      color: '#fff',
                      fontStyle: 'italic',
                      textAlign: 'center',
                      borderRadius: 12,
                    }}
                  >
                    {overlayText}
                  </div>
                )}
              </div>
            ) : (
              <div className="auth-bg-art">
                <BrandArt style={{ position: 'absolute', inset: 0 }} />
              </div>
            ))}
          <div className="auth-modal-card">
            <div style={{ marginBottom: 24 }}>{header}</div>
            {content}
            {versionFooter}
          </div>
        </div>
      </div>
    );
  }

  const side = layout === 'split-left' ? 'left' : 'right';
  return (
    <div className="auth-root auth-pagein">
      <div className={`auth-split ${side}`}>
        <div className="auth-form-col">
          {header}
          {content}
          <div style={{ height: 8 }} />
          {versionFooter}
        </div>
        {brandPanel}
      </div>
    </div>
  );
}
